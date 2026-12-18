import { and, eq, lt } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { PlannedPage } from "@/server/db/schema";
import { detect_options_schema } from "@/types/api";
import { JOB_PRIORITY } from "@/types/enums";
import { enqueue_job } from "@/server/services/jobs";
import { local_copy } from "@/server/services/storage";
import { plan_of, workspace_plan_by_id } from "@/server/services/plan";
import type { ClaimedJob } from "@/worker/queue";
import { open_pdf_file, type Mupdf } from "./page";
import { run_chunk } from "./convert_chunk";
import { finish_run } from "./finalize_pdf";
import { PlanLimitJobError, chunk_pages, set_progress, show_failure, supersede_older_runs } from "./pdf_run";

/**
 * pdf.process — the first step of converting a PDF (see pdf_run.ts for the whole run).
 * Payload: { publicationId, sourceId, autoHotspots?: DetectOptions, insertAfter?: number, freshHotspots?: boolean }
 *
 *  1. Open the PDF from disk (read on demand, never loaded whole) and read every page's size.
 *  2. Plan the output pages: pre-made spreads (a landscape page among portrait pages) are split
 *     in two; this needs all pages at once (the typical page shape).
 *  3. Check the plan's page limit, create the run, and queue one pdf.chunk per
 *     PDF_CHUNK_PAGES source pages. A PDF that fits in one chunk is converted right here.
 */

type Rect = [number, number, number, number];

const SPREAD_RATIO = 1.15; // page counts as a spread if width/height is above this…
const PORTRAIT_RATIO = 0.95; // …while the typical page is portrait (below this)

export function plan_output_pages(bounds: Rect[]): PlannedPage[] {
  const ratios = bounds.map(([x0, y0, x1, y1]) => (x1 - x0) / (y1 - y0));
  const sorted = [...ratios].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 1;
  const split_spreads = median < PORTRAIT_RATIO;

  return bounds.flatMap(([x0, y0, x1, y1], i): PlannedPage[] => {
    const w = x1 - x0;
    const h = y1 - y0;
    if (split_spreads && ratios[i] > SPREAD_RATIO) {
      return [
        { sourcePage: i, split: "left", width: w / 2, height: h },
        { sourcePage: i, split: "right", width: w / 2, height: h },
      ];
    }
    return [{ sourcePage: i, split: "full", width: w, height: h }];
  });
}

/** Small runs (up to this many output pages) get interactive priority: someone is waiting for them. */
const INTERACTIVE_PAGES = 100;

export async function process_pdf(job: ClaimedJob): Promise<void> {
  const publication_id = String(job.payload.publicationId);
  const source_id = String(job.payload.sourceId);
  const insert_after = typeof job.payload.insertAfter === "number" ? job.payload.insertAfter : null;
  const mode = insert_after == null ? "full" : "insert";
  // Without options: the PDF's own links and hotspot annotations become hotspots (explicit in the file).
  const detect = job.payload.autoHotspots
    ? detect_options_schema.parse(job.payload.autoHotspots)
    : { annotations: true, links: true, urls: false, products: false };

  const [pub] = await db
    .select({ id: schema.publications.id, workspaceId: schema.publications.workspaceId })
    .from(schema.publications)
    .where(eq(schema.publications.id, publication_id));
  const [source] = await db.select().from(schema.publication_sources).where(eq(schema.publication_sources.id, source_id));
  if (!pub || !source) {
    console.log(`[pdf] publication ${publication_id} was deleted; skipping`);
    return;
  }

  try {
    await set_progress(publication_id, { processingStatus: "processing", processingProgress: 0, processingError: null });
    const plan = plan_of(await workspace_plan_by_id(pub.workspaceId));
    const { pages, source_count } = await read_plan(await local_copy(source.fileKey), plan.limits.pagesPerPdf, plan.name);

    // Keep hotspots of pages that already exist (re-processing / replace PDF).
    const kept_pages =
      mode === "full" && job.payload.freshHotspots !== true
        ? (
            await db
              .select({ pageNumber: schema.publication_pages.pageNumber, overlays: schema.publication_pages.overlays })
              .from(schema.publication_pages)
              .where(eq(schema.publication_pages.publicationId, publication_id))
          )
            .filter((p) => p.pageNumber > 0 && p.overlays.items.length > 0)
            .map((p) => p.pageNumber)
        : [];
    if (mode === "insert") {
      // Staged pages of an earlier failed attempt.
      await db
        .delete(schema.publication_pages)
        .where(and(eq(schema.publication_pages.publicationId, publication_id), lt(schema.publication_pages.pageNumber, 0)));
    }

    const chunks_total = Math.ceil(source_count / chunk_pages());
    const [run] = await db
      .insert(schema.pdf_runs)
      .values({
        publicationId: publication_id,
        sourceId: source_id,
        mode,
        insertAfter: insert_after,
        detect,
        pages,
        keptPages: kept_pages,
        sourcePageCount: source_count,
        chunksTotal: chunks_total,
      })
      .returning();
    await set_progress(publication_id, { currentPdfRunId: run.id, processingProgress: 0, ...(mode === "full" ? { pageCount: pages.length } : {}) });
    await supersede_older_runs(publication_id, run.id);
    console.log(`[pdf] ${publication_id}: ${source_count} PDF pages -> ${pages.length} pages in ${chunks_total} chunk(s) (${mode})`);

    if (chunks_total === 1) {
      // Fits in one chunk: no point queueing it.
      await run_chunk(run, 0);
      await finish_run(run.id);
      return;
    }
    const priority = pages.length <= INTERACTIVE_PAGES ? JOB_PRIORITY.interactive : JOB_PRIORITY.normal;
    for (let index = 0; index < chunks_total; index++) {
      await enqueue_job("pdf.chunk", { runId: run.id, index, publicationId: publication_id }, { workspaceId: pub.workspaceId, priority });
    }
  } catch (err) {
    const final = job.attempts >= job.maxAttempts || err instanceof PlanLimitJobError;
    await show_failure(publication_id, mode, err, final);
    if (err instanceof PlanLimitJobError) return; // shown on the publication; nothing to retry
    throw err;
  }
}

/** Page sizes of the whole PDF, read from disk, and the output pages planned from them. */
async function read_plan(file: string, max_pages: number | null, plan_name: string): Promise<{ pages: PlannedPage[]; source_count: number }> {
  const mupdf: Mupdf = await import("mupdf");
  const doc = open_pdf_file(mupdf, file);
  try {
    if (doc.needsPassword()) throw new Error("PDF needs a password");
    const source_count = doc.countPages();
    if (source_count === 0) throw new Error("The PDF has no pages");
    if (max_pages != null && source_count > max_pages) {
      throw new PlanLimitJobError(`This PDF has ${source_count} pages; the ${plan_name} plan allows up to ${max_pages} pages per PDF.`);
    }
    const bounds: Rect[] = [];
    for (let i = 0; i < source_count; i++) {
      const page = doc.loadPage(i);
      bounds.push(page.getBounds() as Rect);
      page.destroy();
    }
    return { pages: plan_output_pages(bounds), source_count };
  } finally {
    doc.destroy();
  }
}
