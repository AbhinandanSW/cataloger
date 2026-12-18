import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Worker } from "node:worker_threads";
import { and, eq, inArray, sql, type SQLWrapper } from "drizzle-orm";
import { atomic, db, schema } from "@/server/db/client";
import type { PageOverlays } from "@/types/overlay";
import { JOB_PRIORITY } from "@/types/enums";
import { enqueue_job } from "@/server/services/jobs";
import { local_copy } from "@/server/services/storage";
import { page_ref_statements } from "@/server/services/product_refs";
import { build_product_index } from "@/worker/jobs/hotspots/detect";
import type { ClaimedJob } from "@/worker/queue";
import { open_pdf_file, process_page, type Mupdf, type PageResult, type PageTask } from "./page";
import type { WorkerInit, WorkerMessage } from "./page_thread";
import {
  STAGE_BASE,
  SupersededError,
  chunk_pages,
  count_saved_pages,
  current_run,
  fail_run,
  load_products,
  pdf_worker_count,
  show_failure,
  type PdfRun,
} from "./pdf_run";

/**
 * pdf.chunk — converts one chunk of a run: source pages [index × PDF_CHUNK_PAGES, …) of the
 * PDF. Payload: { runId, index, publicationId }.
 *
 * The PDF is read from disk on demand (each worker thread opens its own view), so memory
 * follows the pages being converted, not the file size. Pages are written under fixed keys,
 * so a retried chunk overwrites its own earlier output. The chunk that completes the run
 * queues pdf.finalize, exactly once.
 */
export async function convert_chunk(job: ClaimedJob): Promise<Record<string, unknown> | void> {
  const run_id = String(job.payload.runId);
  const index = Number(job.payload.index);
  const run = await current_run(run_id);
  if (!run) return { skipped: "superseded" };

  try {
    const last = await run_chunk(run, index);
    if (last) {
      await enqueue_job("pdf.finalize", { runId: run.id, publicationId: run.publicationId }, { priority: JOB_PRIORITY.interactive });
    }
  } catch (err) {
    if (err instanceof SupersededError) return { skipped: "superseded" };
    const final = job.attempts >= job.maxAttempts;
    if (final) await fail_run(run.id);
    await show_failure(run.publicationId, run.mode, err, final);
    throw err;
  }
}

/**
 * Converts chunk `index` of the run and counts it as done. Returns true when it was the last
 * chunk of the run to finish (the caller finalizes). Throws SupersededError if a newer upload
 * took over meanwhile.
 */
export async function run_chunk(run: PdfRun, index: number): Promise<boolean> {
  const started = Date.now();
  const pages_table = schema.publication_pages;
  const per_chunk = chunk_pages();
  const first_src = index * per_chunk;
  const end_src = Math.min(first_src + per_chunk, run.sourcePageCount);
  const offset = run.mode === "insert" ? (run.insertAfter ?? 0) : 0;

  // Output pages of this chunk (numbered in plan order across the whole run).
  const tasks: PageTask[] = [];
  run.pages.forEach((out, i) => {
    if (out.sourcePage < first_src || out.sourcePage >= end_src) return;
    const n = i + 1;
    let task = tasks.at(-1);
    if (!task || task.src !== out.sourcePage) tasks.push((task = { src: out.sourcePage, outputs: [] }));
    task.outputs.push({ n, finalNumber: offset + n, split: out.split, width: out.width, height: out.height, detect: !run.keptPages.includes(n) });
  });
  if (tasks.length === 0) return count_chunk_done(run, index);
  const first_n = tasks[0].outputs[0].n;
  const last_n = tasks.at(-1)!.outputs.at(-1)!.n;

  // Hotspots kept from the pages being replaced, for this chunk's page numbers.
  const kept = new Map<number, PageOverlays>();
  if (run.mode === "full") {
    const kept_here = run.keptPages.filter((n) => n >= first_n && n <= last_n);
    if (kept_here.length > 0) {
      const rows = await db
        .select({ pageNumber: pages_table.pageNumber, overlays: pages_table.overlays })
        .from(pages_table)
        .where(and(eq(pages_table.publicationId, run.publicationId), inArray(pages_table.pageNumber, kept_here)));
      for (const r of rows) kept.set(r.pageNumber, r.overlays);
    }
  }

  const [source] = await db.select({ fileKey: schema.publication_sources.fileKey }).from(schema.publication_sources).where(eq(schema.publication_sources.id, run.sourceId));
  const [pub] = await db.select({ workspaceId: schema.publications.workspaceId }).from(schema.publications).where(eq(schema.publications.id, run.publicationId));
  if (!source || !pub) throw new SupersededError("The publication or its PDF was deleted");
  const products = run.detect.products ? await load_products(pub.workspaceId) : null;
  const plan_by_n = new Map(run.pages.map((out, i) => [i + 1, out]));
  const total = run.pages.length;

  // Results arrive in any order; rows + progress are written one page at a time.
  const save = async (result: PageResult) => {
    if (!(await current_run(run.id))) throw new SupersededError("A newer upload replaced this one");
    const writes: SQLWrapper[] = [];
    for (const out of result.outputs) {
      const p = plan_by_n.get(out.n)!;
      const overlays: PageOverlays = kept.get(out.n) ?? { schemaVersion: 1, items: out.items };
      const values = {
        publicationId: run.publicationId,
        pageNumber: run.mode === "insert" ? STAGE_BASE - out.n : out.n,
        sourceId: run.sourceId,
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
          .insert(pages_table)
          .values(values)
          .onConflictDoUpdate({
            target: [pages_table.publicationId, pages_table.pageNumber],
            // An open editor must reload this page rather than overwrite it.
            set: { ...values, overlaysVersion: sql`${pages_table.overlaysVersion} + 1` },
          }),
      );
      if (run.mode === "full" && !kept.has(out.n)) writes.push(...page_ref_statements(run.publicationId, out.n, overlays));
    }
    const k = result.outputs.length;
    const progress = schema.publications.processingProgress;
    await atomic([...writes, db.update(schema.publications).set({ processingProgress: sql`LEAST(${progress} + ${k}, ${total})` }).where(eq(schema.publications.id, run.publicationId))]);
    count_saved_pages(k);
  };

  const prefix = `pages/${run.publicationId}/${run.sourceId}`;
  const file = await local_copy(source.fileKey);
  const workers = pdf_worker_count(end_src - first_src);
  if (workers > 0) {
    await run_page_pool(tasks, workers, { localPath: file, prefix, detect: run.detect, products, pageOffset: offset }, save);
  } else {
    const mupdf: Mupdf = await import("mupdf");
    const doc = open_pdf_file(mupdf, file);
    try {
      const ctx = { mupdf, doc, prefix, detect: run.detect, products: products ? build_product_index(products) : undefined, pageOffset: offset };
      for (const task of tasks) await save(await process_page(ctx, task));
    } finally {
      doc.destroy();
    }
  }

  const last = await count_chunk_done(run, index);
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`[pdf] ${run.publicationId} chunk ${index + 1}/${run.chunksTotal}: pages ${first_n}–${last_n} (${workers || "no"} workers, ${secs} s)`);
  return last;
}

/**
 * Counts the chunk as done, once: the row lock serializes chunks finishing together, and a
 * retried chunk that was already counted changes nothing. True for the run's last chunk.
 */
async function count_chunk_done(run: PdfRun, index: number): Promise<boolean> {
  const r = schema.pdf_runs;
  const [row] = await db
    .update(r)
    .set({
      doneChunks: sql`${r.doneChunks} || jsonb_build_array(${index}::int)`,
      chunksDone: sql`${r.chunksDone} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(r.id, run.id), eq(r.status, "converting"), sql`NOT (${r.doneChunks} @> jsonb_build_array(${index}::int))`))
    .returning({ chunksDone: r.chunksDone, chunksTotal: r.chunksTotal });
  return !!row && row.chunksDone >= row.chunksTotal;
}

// ---- worker threads -------------------------------------------------------------

/**
 * The worker thread's source file. Run by Node directly (it strips the types). When this module
 * is bundled into the Next.js server (embedded database: the worker runs inside next dev),
 * import.meta.url no longer points at the source folder, so fall back to the project's copy.
 */
function page_worker_file(): URL {
  const here = import.meta.url.startsWith("file:") ? path.dirname(fileURLToPath(import.meta.url)) : null;
  const own = here ? path.join(here, "page_thread.ts") : null;
  return pathToFileURL(own && existsSync(own) ? own : path.join(/*turbopackIgnore: true*/ process.cwd(), "worker", "jobs", "pdf", "page_thread.ts"));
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
async function run_page_pool(tasks: PageTask[], count: number, init: WorkerInit, save: (r: PageResult) => Promise<void>) {
  const workers: Worker[] = [];
  let next = 0;
  let failure: Error | null = null;
  let saving = Promise.resolve();

  try {
    await Promise.all(
      Array.from({ length: count }, () => {
        const worker = new (threads().Worker)(page_worker_file(), {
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
