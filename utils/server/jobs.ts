import { db, schema } from "@/db/client";
import type { JobType } from "@/types/enums";

/**
 * Adds a job to the Postgres queue, then wakes the worker if it sleeps between jobs
 * (WORKER_WAKE_URL, e.g. the Cloudflare Worker in front of the worker container).
 * A worker that polls the queue (own process, or inside next dev) needs no wake-up. SERVER ONLY.
 */
export async function enqueueJob(
  type: JobType,
  payload: Record<string, unknown>,
  opts: { runAt?: Date; maxAttempts?: number } = {},
) {
  const [job] = await db
    .insert(schema.jobs)
    .values({
      type,
      payload,
      runAt: opts.runAt ?? new Date(),
      maxAttempts: opts.maxAttempts ?? 3,
    })
    .returning();
  if (!opts.runAt || opts.runAt.getTime() <= Date.now()) await wakeWorker();
  return job;
}

/**
 * Asks the worker to run queued jobs now. Never throws: if the wake-up is lost, the worker's
 * regular tick (every few minutes) still picks the job up.
 */
export async function wakeWorker() {
  const url = process.env.WORKER_WAKE_URL;
  if (!url) return;
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/run`, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.WORKER_SECRET ?? ""}` },
      signal: AbortSignal.timeout(2500), // a sleeping free host may take a minute to boot; the boot drains the queue anyway
    });
    if (!res.ok) console.error(`[jobs] waking the worker failed: ${res.status}`);
  } catch (err) {
    console.error("[jobs] waking the worker failed", err);
  }
}
