import { and, eq, gt } from "drizzle-orm";
import { atomic, db, schema } from "@/server/db/client";
import type { TocEntry } from "@/types/overlay";
import { apply_page_order } from "@/server/services/page_order";
import { drop_local_copy } from "@/server/services/storage";
import type { ClaimedJob } from "@/worker/queue";
import { current_run, fail_run, show_failure } from "./pdf_run";

/**
 * pdf.finalize — the last step of a run, after every chunk is done. Payload: { runId, publicationId }.
 *  - insert: places the staged pages after `insertAfter` (renumbers hotspots, TOC, product refs)
 *  - full: removes pages beyond the new page count (a shorter replacement PDF); TOC entries follow
 * Then marks the publication ready and removes this worker's downloaded copy of the PDF.
 */
export async function finalize_pdf(job: ClaimedJob): Promise<Record<string, unknown> | void> {
  const run_id = String(job.payload.runId);
  try {
    if (!(await finish_run(run_id))) return { skipped: "superseded" };
  } catch (err) {
    const final = job.attempts >= job.maxAttempts;
    const run = await current_run(run_id);
    if (run) {
      if (final) await fail_run(run.id);
      await show_failure(run.publicationId, run.mode, err, final);
    }
    throw err;
  }
}

/** Finishes the run if it is still current. Returns false when it was superseded. */
export async function finish_run(run_id: string): Promise<boolean> {
  const run = await current_run(run_id);
  if (!run) return false;
  const pages_table = schema.publication_pages;
  const n = run.pages.length;
  const publication_id = run.publicationId;

  if (run.mode === "insert") {
    const rows = await db.select({ id: pages_table.id, pageNumber: pages_table.pageNumber }).from(pages_table).where(eq(pages_table.publicationId, publication_id));
    const kept_rows = rows.filter((r) => r.pageNumber > 0).sort((a, b) => a.pageNumber - b.pageNumber);
    const staged = rows.filter((r) => r.pageNumber < 0).sort((a, b) => b.pageNumber - a.pageNumber); // -1000001 first
    const at = Math.min(run.insertAfter ?? 0, kept_rows.length);
    await apply_page_order(publication_id, [...kept_rows.slice(0, at), ...staged, ...kept_rows.slice(at)].map((r) => r.id));
    await atomic([
      db.update(schema.publication_sources).set({ pageCount: run.sourcePageCount }).where(eq(schema.publication_sources.id, run.sourceId)),
      db.update(schema.publications).set({ processingStatus: "ready", processingProgress: n, processingError: null }).where(eq(schema.publications.id, publication_id)),
      db.update(schema.pdf_runs).set({ status: "done", updatedAt: new Date() }).where(eq(schema.pdf_runs.id, run.id)),
    ]);
  } else {
    const [pub] = await db.select({ toc: schema.publications.toc }).from(schema.publications).where(eq(schema.publications.id, publication_id));
    await atomic([
      db.delete(pages_table).where(and(eq(pages_table.publicationId, publication_id), gt(pages_table.pageNumber, n))),
      db
        .delete(schema.publication_product_refs)
        .where(and(eq(schema.publication_product_refs.publicationId, publication_id), gt(schema.publication_product_refs.pageNumber, n))),
      db.update(schema.publication_sources).set({ pageCount: run.sourcePageCount }).where(eq(schema.publication_sources.id, run.sourceId)),
      db
        .update(schema.publications)
        .set({
          processingStatus: "ready",
          processingProgress: n,
          pageCount: n,
          processingError: null,
          toc: (pub?.toc ?? []).map((e: TocEntry) => ({ ...e, page: Math.min(e.page, n) })),
        })
        .where(eq(schema.publications.id, publication_id)),
      db.update(schema.pdf_runs).set({ status: "done", updatedAt: new Date() }).where(eq(schema.pdf_runs.id, run.id)),
    ]);
  }

  const [source] = await db.select({ fileKey: schema.publication_sources.fileKey }).from(schema.publication_sources).where(eq(schema.publication_sources.id, run.sourceId));
  if (source) await drop_local_copy(source.fileKey);
  const secs = ((Date.now() - run.createdAt.getTime()) / 1000).toFixed(1);
  console.log(`[pdf] ${publication_id}: ${run.sourcePageCount} PDF pages -> ${n} pages (${run.mode}, ${run.chunksTotal} chunk(s), ${secs} s)`);
  return true;
}
