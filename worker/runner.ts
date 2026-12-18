import { schedule } from "node-cron";
import { DATABASE_URL, DB_LABEL } from "@/server/db/client";
import { STORAGE_LABEL } from "@/server/services/storage";
import { enqueue_due_feed_syncs } from "./jobs/feed_sync";
import { handlers } from "./jobs";
import { HEARTBEAT_MS, claim_next_job, complete_job, fail_job, heartbeat, recover_stale_jobs } from "./queue";
import { sweep_stale_multipart_uploads } from "@/server/services/multipart";
import { apply_scheduled_statuses } from "./schedules";

/**
 * The background worker, in two shapes:
 *  - start_worker: long-running job loops that poll the queue every second, plus the
 *    minute-by-minute schedules (own process on a server, or inside `next dev` with the
 *    embedded database).
 *  - run_one_job / run_schedules / drain: the same work on demand, for a worker that sleeps
 *    between wake-ups (Cloudflare Containers, see worker/server.ts).
 */

const POLL_MS = 1000;

/**
 * How many jobs one worker process runs at the same time (WORKER_CONCURRENCY, default 1).
 * Locally this stands in for a pool of worker containers; in production it lets one bigger
 * container use its CPUs. Claiming uses SKIP LOCKED, so loops never get the same job.
 */
export function worker_concurrency(): number {
  const configured = Math.floor(Number(process.env.WORKER_CONCURRENCY));
  return Number.isFinite(configured) && configured >= 1 ? Math.min(configured, 16) : 1;
}

/** Claims and runs one queued job, renewing its lease while it runs. Returns false when the queue is empty. */
export async function run_one_job(): Promise<boolean> {
  const job = await claim_next_job();
  if (!job) return false;
  const started = Date.now();
  const lease = setInterval(() => {
    heartbeat(job)
      .then((ok) => ok || console.error(`[worker] ${job.type} ${job.id} lost its lease (requeued after a stall); its result will be ignored`))
      .catch((err) => console.error("[worker] heartbeat failed", err));
  }, HEARTBEAT_MS);
  try {
    const result = await handlers[job.type](job);
    if (await complete_job(job, result)) console.log(`[worker] ${job.type} ${job.id} done in ${Date.now() - started} ms`);
  } catch (err) {
    const final = await fail_job(job, err);
    console.error(`[worker] ${job.type} ${job.id} failed (attempt ${job.attempts}${final ? ", giving up" : ", will retry"})`, err);
  } finally {
    clearInterval(lease);
  }
  return true;
}

/**
 * Jobs of crashed workers back to the queue, feed syncs that are due, and publications
 * scheduled to go live or back to draft. Runs on its own timer, never behind a job.
 */
export async function run_schedules() {
  const recovered = await recover_stale_jobs().catch((e) => (console.error("[cron] stale jobs", e), 0));
  if (recovered) console.log(`[worker] requeued ${recovered} stale job(s)`);
  await enqueue_due_feed_syncs().catch((e) => console.error("[cron] feeds", e));
  await apply_scheduled_statuses().catch((e) => console.error("[cron] schedules", e));
  const swept = await sweep_stale_multipart_uploads().catch((e) => (console.error("[cron] uploads", e), 0));
  if (swept) console.log(`[worker] removed ${swept} unfinished upload(s)`);
}

/** Runs jobs, `worker_concurrency()` at a time, until the queue is empty. Returns how many ran. */
export async function drain(): Promise<number> {
  const loop = async () => {
    let n = 0;
    while (await run_one_job().catch((err) => (console.error("[worker] job error", err), false))) n++;
    return n;
  };
  const counts = await Promise.all(Array.from({ length: worker_concurrency() }, loop));
  return counts.reduce((a, b) => a + b, 0);
}

export async function start_worker(where: string): Promise<() => Promise<void>> {
  let stopping = false;

  const loop_count = worker_concurrency();

  // Only this process can open the embedded database, so a job still "running" there belongs
  // to a process that is gone: requeue it now. A shared database may have other live workers.
  const recovered = await recover_stale_jobs(DATABASE_URL ? undefined : 0);
  console.log(
    `[worker] started (${where}) · ${loop_count} job loop(s) · db ${DB_LABEL} · files ${STORAGE_LABEL}` +
      (recovered ? ` · requeued ${recovered} stale job(s)` : ""),
  );

  const cron_task = schedule("* * * * *", run_schedules);

  const job_loop = async () => {
    while (!stopping) {
      const did_work = await run_one_job().catch((err) => {
        console.error("[worker] loop error", err);
        return false;
      });
      if (!did_work) await new Promise((r) => setTimeout(r, POLL_MS));
    }
  };
  const loops = Array.from({ length: loop_count }, job_loop);

  return async () => {
    stopping = true;
    cron_task.stop();
    await Promise.all(loops);
  };
}
