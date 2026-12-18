import { sql } from "drizzle-orm";
import { db, query } from "@/server/db/client";
import type { JobType } from "@/types/enums";

/**
 * Minimal job queue on the Postgres `jobs` table.
 * Claiming is one UPDATE … RETURNING over a row picked with FOR UPDATE SKIP LOCKED, so any
 * number of worker processes can poll and no two ever get the same job.
 *
 * A running job is leased: its worker renews `locked_at` every HEARTBEAT_MS, and a job not
 * renewed for STALE_AFTER_MS goes back to the queue (its worker crashed or lost the database).
 * Every update a worker makes is fenced on (status = running, same attempt), so a worker that
 * lost its lease can never overwrite the result of the attempt that replaced it.
 */

export const HEARTBEAT_MS = 30_000;
export const STALE_AFTER_MS = 2 * 60_000;

/**
 * Fair sharing: jobs run by priority, then age, but a workspace never has more than
 * JOB_MAX_PER_WORKSPACE (default 2) running at once, so one big upload cannot take every
 * worker while others wait. Jobs without a workspace are not capped. The cap is soft: two
 * workers claiming at the same instant may both pass it once.
 */
export function job_max_per_workspace(): number {
  const configured = Math.floor(Number(process.env.JOB_MAX_PER_WORKSPACE));
  return Number.isFinite(configured) && configured >= 1 ? configured : 2;
}

export type ClaimedJob = {
  id: string;
  type: JobType;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
};

type Row = { id: string; type: JobType; payload: Record<string, unknown> | string; attempts: number; max_attempts: number };

export async function claim_next_job(): Promise<ClaimedJob | null> {
  const [row] = await query<Row>(
    db,
    sql`UPDATE jobs
           SET status = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
         WHERE id = (
           SELECT id FROM jobs j
            WHERE status = 'queued' AND run_at <= now()
              AND (j.workspace_id IS NULL
                   OR (SELECT count(*) FROM jobs r WHERE r.status = 'running' AND r.workspace_id = j.workspace_id) < ${job_max_per_workspace()})
            ORDER BY priority, run_at
            LIMIT 1
            FOR UPDATE SKIP LOCKED
         )
     RETURNING id, type, payload, attempts, max_attempts`,
  );
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    payload: typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
  };
}

/** Renews the lease. False when the job is no longer this attempt's (requeued or finished). */
export async function heartbeat(job: ClaimedJob): Promise<boolean> {
  const rows = await query<{ id: string }>(
    db,
    sql`UPDATE jobs SET locked_at = now()
         WHERE id = ${job.id} AND status = 'running' AND attempts = ${job.attempts}
     RETURNING id`,
  );
  return rows.length > 0;
}

/** Marks the job done. False when this attempt had lost its lease (nothing is changed). */
export async function complete_job(job: ClaimedJob, result?: Record<string, unknown> | void): Promise<boolean> {
  const rows = await query<{ id: string }>(
    db,
    sql`UPDATE jobs SET status = 'done', locked_at = NULL, last_error = NULL, result = ${result ? JSON.stringify(result) : null}::jsonb, updated_at = now()
         WHERE id = ${job.id} AND status = 'running' AND attempts = ${job.attempts}
     RETURNING id`,
  );
  return rows.length > 0;
}

/**
 * Retries with backoff (30 s, 2 min, 8 min …) until maxAttempts, then marks failed.
 * Returns whether that was the last attempt; does nothing when this attempt had lost its lease.
 */
export async function fail_job(job: ClaimedJob, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const final = job.attempts >= job.maxAttempts;
  const backoff_ms = 30_000 * 4 ** (job.attempts - 1);
  await db.execute(
    sql`UPDATE jobs
           SET status = ${final ? "failed" : "queued"}, locked_at = NULL, last_error = ${message.slice(0, 2000)},
               run_at = now() + make_interval(secs => ${final ? 0 : backoff_ms / 1000}), updated_at = now()
         WHERE id = ${job.id} AND status = 'running' AND attempts = ${job.attempts}`,
  );
  return final;
}

const STOPPED = "The worker stopped while running this job";

/**
 * Jobs whose lease ran out (worker crashed) go back to the queue; those that already used
 * every attempt are marked failed, and a PDF they were converting is marked failed too, so
 * the publication does not show "processing" forever. Returns how many were requeued.
 */
export async function recover_stale_jobs(stale_after_ms = STALE_AFTER_MS) {
  const stale = sql`status = 'running' AND locked_at < now() - make_interval(secs => ${stale_after_ms / 1000})`;
  const requeued = await query<{ id: string }>(
    db,
    sql`UPDATE jobs SET status = 'queued', locked_at = NULL, last_error = ${STOPPED}, updated_at = now()
         WHERE ${stale} AND attempts < max_attempts
     RETURNING id`,
  );
  const failed = await query<{ type: string; publication_id: string | null; run_id: string | null }>(
    db,
    sql`UPDATE jobs SET status = 'failed', locked_at = NULL, last_error = ${STOPPED}, updated_at = now()
         WHERE ${stale} AND attempts >= max_attempts
     RETURNING type, payload->>'publicationId' AS publication_id, payload->>'runId' AS run_id`,
  );
  for (const job of failed) {
    if (!job.type.startsWith("pdf.") || !job.publication_id) continue;
    if (job.run_id) await db.execute(sql`UPDATE pdf_runs SET status = 'failed', updated_at = now() WHERE id = ${job.run_id} AND status = 'converting'`);
    await db.execute(
      sql`UPDATE publications SET processing_status = 'failed', processing_error = 'Converting this PDF stopped several times. Upload it again, or try a smaller file.'
           WHERE id = ${job.publication_id} AND processing_status IN ('queued', 'processing')`,
    );
  }
  if (failed.length) console.error(`[worker] ${failed.length} job(s) failed after their worker stopped ${failed.length > 1 ? "repeatedly" : "on the last attempt"}`);
  return requeued.length;
}
