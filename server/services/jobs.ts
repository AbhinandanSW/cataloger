import { db, schema } from "@/server/db/client";
import { JOB_PRIORITY, type JobType } from "@/types/enums";

/**
 * Adds a job to the Postgres queue, then wakes the worker if it sleeps between jobs
 * (WORKER_WAKE_URL: the Render service, or the Cloudflare Worker in front of a container).
 * A worker that polls the queue (own process, or inside next dev) needs no wake-up. SERVER ONLY.
 */
export type EnqueueOptions = {
  runAt?: Date;
  maxAttempts?: number;
  /** The workspace the job works for: it then counts toward that workspace's fair share. */
  workspaceId?: string | null;
  /** JOB_PRIORITY: 0 interactive, 1 normal, 2 bulk. Default: by job type (DEFAULT_PRIORITY). */
  priority?: number;
};

/** Steps someone is waiting for run before bulk conversion work (pdf.chunk). */
const DEFAULT_PRIORITY: Record<JobType, number> = {
  "pdf.process": JOB_PRIORITY.interactive,
  "pdf.chunk": JOB_PRIORITY.normal,
  "pdf.finalize": JOB_PRIORITY.interactive,
  "feed.sync": JOB_PRIORITY.interactive,
  "hotspots.detect": JOB_PRIORITY.interactive,
  "catalog.build": JOB_PRIORITY.interactive,
};

export async function enqueue_job(type: JobType, payload: Record<string, unknown>, opts: EnqueueOptions = {}) {
  const [job] = await db
    .insert(schema.jobs)
    .values({
      type,
      payload,
      runAt: opts.runAt ?? new Date(),
      maxAttempts: opts.maxAttempts ?? 3,
      workspaceId: opts.workspaceId ?? null,
      priority: opts.priority ?? DEFAULT_PRIORITY[type],
    })
    .returning();
  if (!opts.runAt || opts.runAt.getTime() <= Date.now()) await wake_worker_soon();
  return job;
}

/**
 * Inside a Next.js request the wake-up runs after the response is sent (`after`), so the user
 * never waits for a sleeping worker to answer. Elsewhere (the worker itself, scripts) it runs now.
 */
async function wake_worker_soon() {
  if (!process.env.WORKER_WAKE_URL) return;
  if (process.env.NEXT_RUNTIME) {
    try {
      const { after } = await import("next/server");
      after(wake_worker);
      return;
    } catch {
      // not inside a request (e.g. instrumentation): wake now
    }
  }
  await wake_worker();
}

/**
 * Asks the worker to run queued jobs now. Never throws: if the wake-up is lost, the worker
 * drains the queue when it boots and on its regular tick.
 */
export async function wake_worker() {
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
