import { availableParallelism } from "node:os";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { IndexedProduct } from "@/worker/jobs/hotspots/detect";

/**
 * What the three PDF jobs share. A PDF upload is converted as one run:
 *   pdf.process   opens the PDF, plans the output pages, checks limits, creates the run
 *   pdf.chunk     converts PDF_CHUNK_PAGES source pages (many run at once, on any worker)
 *   pdf.finalize  places inserted pages or trims extra ones, marks the publication ready
 * A newer upload for the same publication supersedes the run: its chunks then do nothing.
 */

export type PdfRun = typeof schema.pdf_runs.$inferSelect;

/** Inserted pages are written with page numbers below this until finalize places them. */
export const STAGE_BASE = -1_000_000;

/** Source pages per chunk job (PDF_CHUNK_PAGES, default 50). A spread never straddles two chunks. */
export function chunk_pages(): number {
  const configured = Math.floor(Number(process.env.PDF_CHUNK_PAGES));
  return Number.isFinite(configured) && configured >= 1 ? configured : 50;
}

/**
 * How many worker threads convert one chunk's pages: PDF_WORKERS, else one per spare CPU core
 * (max 4). Small chunks run in the job's own thread: starting workers costs more than it saves.
 */
const MIN_PAGES_FOR_WORKERS = 8;
export function pdf_worker_count(source_pages: number): number {
  const configured = Number(process.env.PDF_WORKERS);
  const n = Number.isFinite(configured) && configured >= 0 ? configured : Math.min(4, Math.max(1, availableParallelism() - 1));
  return source_pages < MIN_PAGES_FOR_WORKERS ? 0 : Math.min(n, Math.ceil(source_pages / 2));
}

/** A plan limit will not change by retrying: the job stops and says so on the publication. */
export class PlanLimitJobError extends Error {}

/** The run is no longer the publication's current one (a newer upload, or deleted). */
export class SupersededError extends Error {}

export async function set_progress(publication_id: string, values: Partial<typeof schema.publications.$inferInsert>) {
  await db.update(schema.publications).set(values).where(eq(schema.publications.id, publication_id));
}

export function friendly_error(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/password/i.test(msg)) return "This PDF is password-protected. Remove the password and upload it again.";
  if (/cannot (open|recognize)|format error|no objects found/i.test(msg)) return "This file could not be read as a PDF.";
  return msg.slice(0, 300);
}

/** The run if it is still converting and still the publication's current run. */
export async function current_run(run_id: string): Promise<PdfRun | null> {
  const [row] = await db
    .select({ run: schema.pdf_runs, current: schema.publications.currentPdfRunId })
    .from(schema.pdf_runs)
    .innerJoin(schema.publications, eq(schema.publications.id, schema.pdf_runs.publicationId))
    .where(eq(schema.pdf_runs.id, run_id));
  if (!row || row.run.status !== "converting" || row.current !== run_id) return null;
  return row.run;
}

/** Older runs of the publication still converting stop: their chunks will find themselves superseded. */
export async function supersede_older_runs(publication_id: string, run_id: string) {
  await db
    .update(schema.pdf_runs)
    .set({ status: "superseded", updatedAt: new Date() })
    .where(and(eq(schema.pdf_runs.publicationId, publication_id), eq(schema.pdf_runs.status, "converting"), sql`${schema.pdf_runs.id} <> ${run_id}`));
}

/**
 * A conversion step failed. Shows it on the publication: "Retrying: …" while attempts are
 * left, the error once they are not. An insert leaves the publication itself editable.
 */
export async function show_failure(publication_id: string, mode: "full" | "insert", err: unknown, final: boolean) {
  const message = friendly_error(err);
  if (mode === "insert") {
    if (final) {
      // Drop the staged pages: the publication is fine without them.
      await db
        .delete(schema.publication_pages)
        .where(and(eq(schema.publication_pages.publicationId, publication_id), lt(schema.publication_pages.pageNumber, 0)));
    }
    await set_progress(publication_id, {
      processingStatus: final ? "ready" : "queued",
      processingError: final ? `Adding pages failed: ${message}` : `Retrying: ${message}`,
    });
  } else {
    await set_progress(publication_id, {
      processingStatus: final ? "failed" : "queued",
      processingError: final ? message : `Retrying: ${message}`,
    });
  }
}

/** Marks a run failed (its last attempt failed), so later chunks of it stop. */
export async function fail_run(run_id: string) {
  await db
    .update(schema.pdf_runs)
    .set({ status: "failed", updatedAt: new Date() })
    .where(and(eq(schema.pdf_runs.id, run_id), inArray(schema.pdf_runs.status, ["converting"])));
}

/** Active products of the workspace, for matching on the pages (sent to the worker threads). */
export async function load_products(workspace_id: string): Promise<IndexedProduct[]> {
  return db
    .select({ sku: schema.products.sku, title: schema.products.title, gtin: schema.products.gtin, url: schema.products.url })
    .from(schema.products)
    .where(and(eq(schema.products.workspaceId, workspace_id), eq(schema.products.active, true)));
}

/**
 * Crash test (development only): WORKER_CRASH_AFTER_PAGES=300 ends the process once this
 * process has saved that many pages, leaving its jobs "running" so retry and stale-job
 * recovery can be watched locally. Ignored in production.
 */
const CRASH_AFTER_PAGES = process.env.NODE_ENV === "production" ? 0 : Number(process.env.WORKER_CRASH_AFTER_PAGES) || 0;
let pages_saved = 0;
export function count_saved_pages(n: number) {
  pages_saved += n;
  if (CRASH_AFTER_PAGES > 0 && pages_saved >= CRASH_AFTER_PAGES) {
    console.error(`[pdf] WORKER_CRASH_AFTER_PAGES=${CRASH_AFTER_PAGES}: crashing on purpose after ${pages_saved} pages`);
    process.exit(1);
  }
}
