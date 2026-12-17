import { availableParallelism, tmpdir } from "node:os";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Worker } from "node:worker_threads";
import { and, eq, gt, lt, sql, type SQLWrapper } from "drizzle-orm";
import { atomic, db, schema } from "@/server/db/client";
import { detectOptionsSchema, type DetectOptions } from "@/types/api";
import type { PageSplit } from "@/types/enums";
import type { PageOverlays, TocEntry } from "@/types/overlay";
import { deletePrefix, getFile } from "@/server/services/storage";
import { planOf, workspacePlanById } from "@/server/services/plan";
import { applyPageOrder } from "@/server/services/page_order";
import { pageRefStatements } from "@/server/services/product_refs";
import { buildProductIndex, type IndexedProduct } from "@/worker/jobs/hotspots/detect";
import { processPage, type Mupdf, type PageResult, type PageTask } from "./page";
import type { WorkerInit, WorkerMessage } from "./page_thread";
import type { ClaimedJob } from "@/worker/queue";

/**
 * pdf.process — turns a PDF into page images.
 * Payload: { publicationId, sourceId, autoHotspots?: DetectOptions, insertAfter?: number, freshHotspots?: boolean }
 *
 *  1. Open the PDF with mupdf (WebAssembly, no native install).
 *  2. Detect pre-made spreads (a landscape page among portrait pages) and split them in two.
 *  3. Convert pages in parallel worker threads (see pdfPage.ts): render once at the largest
 *     size, sharp makes 4 WebP sizes, extract text, detect hotspots for new pages.
 *  4. As each page comes back: upsert its publication_pages rows and the progress.
 *  5. Mark ready (or failed on the last attempt). Hotspots of existing page numbers are kept.
 */

type Rect = [number, number, number, number];

/** One output page = one PDF page, or one half of a spread. */
type OutputPage = { sourcePage: number; split: PageSplit; width: number; height: number };

const SPREAD_RATIO = 1.15; // page counts as a spread if width/height is above this…
const PORTRAIT_RATIO = 0.95; // …while the typical page is portrait (below this)

export function planOutputPages(bounds: Rect[]): OutputPage[] {
  const ratios = bounds.map(([x0, y0, x1, y1]) => (x1 - x0) / (y1 - y0));
  const sorted = [...ratios].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 1;
  const splitSpreads = median < PORTRAIT_RATIO;

  return bounds.flatMap(([x0, y0, x1, y1], i): OutputPage[] => {
    const w = x1 - x0;
    const h = y1 - y0;
    if (splitSpreads && ratios[i] > SPREAD_RATIO) {
      return [
        { sourcePage: i, split: "left", width: w / 2, height: h },
        { sourcePage: i, split: "right", width: w / 2, height: h },
      ];
    }
    return [{ sourcePage: i, split: "full", width: w, height: h }];
  });
}

/**
 * How many worker threads convert pages: PDF_WORKERS, else one per spare CPU core (max 4).
 * Small PDFs are done in the job's own thread: starting workers costs more than it saves.
 */
const MIN_PAGES_FOR_WORKERS = 8;
export function pdfWorkerCount(sourcePages: number): number {
  const configured = Number(process.env.PDF_WORKERS);
  const n = Number.isFinite(configured) && configured >= 0 ? configured : Math.min(4, Math.max(1, availableParallelism() - 1));
  return sourcePages < MIN_PAGES_FOR_WORKERS ? 0 : Math.min(n, Math.ceil(sourcePages / 2));
}

async function setProgress(publicationId: string, values: Partial<typeof schema.publications.$inferInsert>) {
  await db.update(schema.publications).set(values).where(eq(schema.publications.id, publicationId));
}

/**
 * What the job does with the converted pages:
 *  - "full":   the publication's pages ARE this PDF (new upload, replace PDF). Hotspots of
 *              existing page numbers are kept; pages beyond the new count are removed.
 *  - "full" + fresh: the same, but old hotspots are replaced too (a rebuilt catalog brings its own).
 *  - "insert": the PDF's pages are added after page `after`; existing pages move down.
 */
type Mode = { kind: "full"; fresh?: boolean } | { kind: "insert"; after: number };

/** Staged (inserted, not yet placed) pages use page numbers below this. */
const STAGE_BASE = -1_000_000;

export async function processPdf(job: ClaimedJob): Promise<void> {
  const publicationId = String(job.payload.publicationId);
  const sourceId = String(job.payload.sourceId);
  const mode: Mode =
    typeof job.payload.insertAfter === "number" ? { kind: "insert", after: job.payload.insertAfter } : { kind: "full", fresh: job.payload.freshHotspots === true };
  // Without options: the PDF's own links and hotspot annotations become hotspots (explicit in the file).
  const detect = job.payload.autoHotspots
    ? detectOptionsSchema.parse(job.payload.autoHotspots)
    : { annotations: true, links: true, urls: false, products: false };

  const [pub] = await db
    .select({ id: schema.publications.id, workspaceId: schema.publications.workspaceId })
    .from(schema.publications)
    .where(eq(schema.publications.id, publicationId));
  const [source] = await db.select().from(schema.publicationSources).where(eq(schema.publicationSources.id, sourceId));
  if (!pub || !source) {
    console.log(`[pdf] publication ${publicationId} was deleted; skipping`);
    return;
  }

  try {
    await setProgress(publicationId, { processingStatus: "processing", processingProgress: 0, processingError: null });
    const products = detect.products ? await loadProducts(pub.workspaceId) : null;
    const plan = planOf(await workspacePlanById(pub.workspaceId));
    await convert(publicationId, sourceId, source.fileKey, mode, detect, products, { maxPages: plan.limits.pagesPerPdf, planName: plan.name });
  } catch (err) {
    // A plan limit will not change by retrying.
    const final = job.attempts >= job.maxAttempts || err instanceof PlanLimitJobError;
    const message = friendlyError(err);
    if (mode.kind === "insert") {
      // The publication itself is fine: drop the staged pages and keep it editable.
      await db.delete(schema.publicationPages).where(and(eq(schema.publicationPages.publicationId, publicationId), lt(schema.publicationPages.pageNumber, 0)));
      await setProgress(publicationId, {
        processingStatus: final ? "ready" : "queued",
        processingError: final ? `Adding pages failed: ${message}` : `Retrying: ${message}`,
      });
    } else {
      await setProgress(publicationId, {
        processingStatus: final ? "failed" : "queued",
        processingError: final ? message : `Retrying: ${message}`,
      });
    }
    if (err instanceof PlanLimitJobError) return; // shown on the publication; nothing to retry
    throw err;
  }
}

class PlanLimitJobError extends Error {}

/** Active products of the workspace, for matching on the pages (sent to the worker threads). */
async function loadProducts(workspaceId: string): Promise<IndexedProduct[]> {
  return db
    .select({ sku: schema.products.sku, title: schema.products.title, gtin: schema.products.gtin, url: schema.products.url })
    .from(schema.products)
    .where(and(eq(schema.products.workspaceId, workspaceId), eq(schema.products.active, true)));
}

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/password/i.test(msg)) return "This PDF is password-protected. Remove the password and upload it again.";
  if (/cannot (open|recognize)|format error|no objects found/i.test(msg)) return "This file could not be read as a PDF.";
  return msg.slice(0, 300);
}

async function convert(
  publicationId: string,
  sourceId: string,
  fileKey: string,
  mode: Mode,
  detect: DetectOptions,
  products: IndexedProduct[] | null,
  limits: { maxPages: number | null; planName: string },
) {
  const mupdf: Mupdf = await import("mupdf");
  const pagesTable = schema.publicationPages;
  const started = Date.now();

  // Page sizes and the plan come from one quick pass in this thread.
  const pdfBytes = await getFile(fileKey);
  const doc = mupdf.Document.openDocument(pdfBytes, "application/pdf");
  let sourceCount: number;
  let plan: OutputPage[];
  try {
    if (doc.needsPassword()) throw new Error("PDF needs a password");
    sourceCount = doc.countPages();
    if (sourceCount === 0) throw new Error("The PDF has no pages");
    if (limits.maxPages != null && sourceCount > limits.maxPages) {
      throw new PlanLimitJobError(`This PDF has ${sourceCount} pages; the ${limits.planName} plan allows up to ${limits.maxPages} pages per PDF.`);
    }
    const bounds: Rect[] = [];
    for (let i = 0; i < sourceCount; i++) {
      const page = doc.loadPage(i);
      bounds.push(page.getBounds() as Rect);
      page.destroy();
    }
    plan = planOutputPages(bounds);
  } catch (err) {
    doc.destroy();
    throw err;
  }
  if (mode.kind === "full") await setProgress(publicationId, { pageCount: plan.length });

  // Keep hotspots of pages that already exist (re-processing / replace PDF).
  const existing =
    mode.kind === "full" && !mode.fresh
      ? await db.select({ pageNumber: pagesTable.pageNumber, overlays: pagesTable.overlays }).from(pagesTable).where(eq(pagesTable.publicationId, publicationId))
      : [];
  const kept = new Map(existing.filter((p) => p.overlays.items.length > 0).map((p) => [p.pageNumber, p.overlays]));

  const prefix = `pages/${publicationId}/${sourceId}`;
  await deletePrefix(prefix); // clean partial output of an earlier failed attempt
  if (mode.kind === "insert") {
    await db.delete(pagesTable).where(and(eq(pagesTable.publicationId, publicationId), lt(pagesTable.pageNumber, 0)));
  }

  // One task per PDF page; output pages are numbered in plan order.
  const offset = mode.kind === "insert" ? mode.after : 0;
  const tasks: PageTask[] = [];
  plan.forEach((out, i) => {
    const n = i + 1;
    let task = tasks.at(-1);
    if (!task || task.src !== out.sourcePage) tasks.push((task = { src: out.sourcePage, outputs: [] }));
    task.outputs.push({ n, finalNumber: offset + n, split: out.split, width: out.width, height: out.height, detect: !kept.has(n) });
  });
  const planByN = new Map(plan.map((out, i) => [i + 1, out]));

  // Results arrive in any order; rows + progress are written one page at a time.
  let done = 0;
  const save = async (result: PageResult) => {
    const writes: SQLWrapper[] = [];
    for (const out of result.outputs) {
      const p = planByN.get(out.n)!;
      const overlays: PageOverlays = kept.get(out.n) ?? { schemaVersion: 1, items: out.items };
      const values = {
        publicationId,
        pageNumber: mode.kind === "insert" ? STAGE_BASE - out.n : out.n,
        sourceId,
        sourcePage: result.src,
        split: p.split,
        width: Math.round(p.width),
        height: Math.round(p.height),
        imageKeys: out.keys,
        text: out.text,
        overlays,
      };
      writes.push(
        db
          .insert(pagesTable)
          .values(values)
          .onConflictDoUpdate({
            target: [pagesTable.publicationId, pagesTable.pageNumber],
            // An open editor must reload this page rather than overwrite it.
            set: { ...values, overlaysVersion: sql`${pagesTable.overlaysVersion} + 1` },
          }),
      );
      if (mode.kind === "full" && !kept.has(out.n)) writes.push(...pageRefStatements(publicationId, out.n, overlays));
    }
    done += result.outputs.length;
    await atomic([...writes, db.update(schema.publications).set({ processingProgress: done }).where(eq(schema.publications.id, publicationId))]);
  };

  const workers = pdfWorkerCount(sourceCount);
  try {
    if (workers > 0) {
      doc.destroy();
      // Worker threads read the PDF from a temp file, so it is downloaded from storage once.
      const localPath = path.join(tmpdir(), `flipbook-${crypto.randomUUID()}.pdf`);
      await writeFile(localPath, pdfBytes);
      try {
        await runPagePool(tasks, workers, { localPath, prefix, detect, products, pageOffset: offset }, save);
      } finally {
        await rm(localPath, { force: true });
      }
    } else {
      const ctx = { mupdf, doc, prefix, detect, products: products ? buildProductIndex(products) : undefined, pageOffset: offset };
      for (const task of tasks) await save(await processPage(ctx, task));
    }
  } finally {
    if (workers === 0) doc.destroy();
  }
  const n = plan.length;

  if (mode.kind === "insert") {
    // Place the staged pages after `after` in one transaction (renumbers hotspots, TOC, refs).
    const rows = await db.select({ id: pagesTable.id, pageNumber: pagesTable.pageNumber }).from(pagesTable).where(eq(pagesTable.publicationId, publicationId));
    const keptRows = rows.filter((r) => r.pageNumber > 0).sort((a, b) => a.pageNumber - b.pageNumber);
    const staged = rows.filter((r) => r.pageNumber < 0).sort((a, b) => b.pageNumber - a.pageNumber); // -1000001 first
    const at = Math.min(mode.after, keptRows.length);
    await applyPageOrder(publicationId, [...keptRows.slice(0, at), ...staged, ...keptRows.slice(at)].map((r) => r.id));
    await atomic([
      db.update(schema.publicationSources).set({ pageCount: sourceCount }).where(eq(schema.publicationSources.id, sourceId)),
      db
        .update(schema.publications)
        .set({ processingStatus: "ready", processingProgress: n, processingError: null })
        .where(eq(schema.publications.id, publicationId)),
    ]);
  } else {
    // Pages beyond the new page count (shorter replacement PDF) are removed; TOC entries follow.
    const [pub] = await db.select({ toc: schema.publications.toc }).from(schema.publications).where(eq(schema.publications.id, publicationId));
    await atomic([
      db.delete(pagesTable).where(and(eq(pagesTable.publicationId, publicationId), gt(pagesTable.pageNumber, n))),
      db
        .delete(schema.publicationProductRefs)
        .where(and(eq(schema.publicationProductRefs.publicationId, publicationId), gt(schema.publicationProductRefs.pageNumber, n))),
      db.update(schema.publicationSources).set({ pageCount: sourceCount }).where(eq(schema.publicationSources.id, sourceId)),
      db
        .update(schema.publications)
        .set({
          processingStatus: "ready",
          processingProgress: n,
          pageCount: n,
          processingError: null,
          toc: (pub?.toc ?? []).map((e: TocEntry) => ({ ...e, page: Math.min(e.page, n) })),
        })
        .where(eq(schema.publications.id, publicationId)),
    ]);
  }
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`[pdf] ${publicationId}: ${sourceCount} PDF pages -> ${n} pages (${mode.kind}, ${workers || "no"} workers, ${secs} s)`);
}

/**
 * The worker thread's source file. Run by Node directly (it strips the types). When this module
 * is bundled into the Next.js server (embedded database: the worker runs inside next dev),
 * import.meta.url no longer points at the source folder, so fall back to the project's copy.
 */
function pageWorkerFile(): URL {
  const here = import.meta.url.startsWith("file:") ? path.dirname(fileURLToPath(import.meta.url)) : null;
  const own = here ? path.join(here, "page_thread.ts") : null;
  return pathToFileURL(own && existsSync(own) ? own : path.join(/*turbopackIgnore: true*/ process.cwd(), "workers", "page_thread.ts"));
}

/**
 * node:worker_threads, loaded at run time. Bundlers (Turbopack, when the worker runs inside
 * next dev) treat `new Worker(...)` as a file to bundle; the thread runs from source instead.
 */
const threads = () => process.getBuiltinModule("node:worker_threads") as typeof import("node:worker_threads");

/**
 * Converts pages in `count` worker threads. Each worker takes the next page as soon as it is
 * free, so slow pages do not hold the others up. `save` runs one result at a time, in the
 * order they finish. The first error stops everything.
 */
async function runPagePool(tasks: PageTask[], count: number, init: WorkerInit, save: (r: PageResult) => Promise<void>) {
  const workers: Worker[] = [];
  let next = 0;
  let failure: Error | null = null;
  let saving = Promise.resolve();

  try {
    await Promise.all(
      Array.from({ length: count }, () => {
        const worker = new (threads().Worker)(pageWorkerFile(), {
          workerData: init,
          // Node runs the .ts file itself; it only warns that the package has no "type" field.
          execArgv: [...process.execArgv, "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"],
        });
        workers.push(worker);
        return new Promise<void>((resolve, reject) => {
          const fail = (err: Error) => {
            failure ??= err;
            reject(failure);
          };
          const feed = () => {
            if (failure || next >= tasks.length) return resolve();
            worker.postMessage(tasks[next++]);
          };
          worker.on("message", (msg: WorkerMessage) => {
            if (msg.type === "ready") return feed();
            if (msg.type === "error") return fail(new Error(msg.message));
            saving = saving.then(() => (failure ? undefined : save(msg.result)));
            saving.then(feed, fail);
          });
          worker.on("error", fail);
          worker.on("exit", (code) => {
            if (code !== 0) fail(new Error(`PDF worker stopped (exit code ${code})`));
          });
        });
      }),
    );
    await saving;
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
}
