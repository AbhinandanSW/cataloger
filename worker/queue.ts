import { sql } from "drizzle-orm";
import { db, query } from "@/server/db/client";
import type { JobType } from "@/types/enums";

/**
 * Minimal job queue on the Postgres `jobs` table.
 * Claiming is one UPDATE … RETURNING over a row picked with FOR UPDATE SKIP LOCKED, so any
 * number of worker processes can poll and no two ever get the same job.
 */

export type ClaimedJob = {
  id: string;
  type: JobType;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
};

type Row = { id: string; type: JobType; payload: Record<string, unknown> | string; attempts: number; max_attempts: number };

export async function claimNextJob(): Promise<ClaimedJob | null> {
  const [row] = await query<Row>(
    db,
    sql`UPDATE jobs
           SET status = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
         WHERE id = (
           SELECT id FROM jobs
            WHERE status = 'queued' AND run_at <= now()
            ORDER BY run_at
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

export async function completeJob(id: string, result?: Record<string, unknown> | void) {
  await db.execute(
    sql`UPDATE jobs SET status = 'done', locked_at = NULL, last_error = NULL, result = ${result ? JSON.stringify(result) : null}::jsonb, updated_at = now()
         WHERE id = ${id}`,
  );
}

/** Retries with backoff (30 s, 2 min, 8 min …) until maxAttempts, then marks failed. */
export async function failJob(job: ClaimedJob, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const final = job.attempts >= job.maxAttempts;
  const backoffMs = 30_000 * 4 ** (job.attempts - 1);
  await db.execute(
    sql`UPDATE jobs
           SET status = ${final ? "failed" : "queued"}, locked_at = NULL, last_error = ${message.slice(0, 2000)},
               run_at = now() + make_interval(secs => ${final ? 0 : backoffMs / 1000}), updated_at = now()
         WHERE id = ${job.id}`,
  );
  return final;
}

/** Jobs left "running" by a crashed worker go back to the queue. */
export async function recoverStaleJobs(staleAfterMs = 15 * 60_000) {
  const rows = await query<{ id: string }>(
    db,
    sql`UPDATE jobs SET status = 'queued', locked_at = NULL, updated_at = now()
         WHERE status = 'running' AND locked_at < now() - make_interval(secs => ${staleAfterMs / 1000})
     RETURNING id`,
  );
  return rows.length;
}
