import { db, schema } from "@/server/db/client";
import type { JobType } from "@/types/enums";

/**
 * Adds a job to the Postgres queue, then wakes the worker if it sleeps between jobs
 * (WORKER_WAKE_URL: the Render service, or the Cloudflare Worker in front of a container).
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
  if (!opts.runAt || opts.runAt.getTime() <= Date.now()) await wakeWorkerSoon();
  return job;
}

/**
 * Inside a Next.js request the wake-up runs after the response is sent (`after`), so the user
 * never waits for a sleeping worker to answer. Elsewhere (the worker itself, scripts) it runs now.
 */
async function wakeWorkerSoon() {
  if (!process.env.WORKER_WAKE_URL) return;
  if (process.env.NEXT_RUNTIME) {
    try {
      const { after } = await import("next/server");
      after(wakeWorker);
      return;
    } catch {
      // not inside a request (e.g. instrumentation): wake now
    }
  }
  await wakeWorker();
}

/**
 * Asks the worker to run queued jobs now. Never throws: if the wake-up is lost, the worker
 * drains the queue when it boots and on its regular tick.
 */
export async function wakeWorker() {
  const url = process.env.WORKER_WAKE_URL;
  if (!url) return;
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/run`, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.WORKER_SECRET ?? ""}` },
      // A sleeping free host takes up to a minute to boot; it drains the queue when it does,
      // so there is no need to wait that long for its answer.
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`[jobs] waking the worker failed: ${res.status}`);
  } catch (err) {
    console.error(`[jobs] waking the worker: no answer yet (${(err as Error).name}); it runs the job when it is up`);
  }
}
