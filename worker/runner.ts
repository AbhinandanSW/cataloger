import { schedule } from "node-cron";
import { DB_LABEL } from "@/server/db/client";
import { wait_for_job, wake_worker } from "@/server/services/jobs";
import { sweep_old_uploads } from "@/server/services/multipart";
import { STORAGE_LABEL } from "@/server/services/storage";
import { back_up_daily } from "./backups";
import { handlers } from "./jobs";
import { enqueue_due_feed_syncs } from "./jobs/feed_sync";
import { HEARTBEAT_MS, claim_next_job, complete_job, fail_job, heartbeat, recover_stale_jobs } from "./queue";
import { apply_scheduled_statuses } from "./schedules";

/**
 * The background worker. It runs inside the Next.js server (instrumentation.ts): job loops that
 * wake as soon as a job is added, plus the minute-by-minute schedules.
 */

/** Longest wait between looks at the queue: retries and jobs with a later run_at come due silently. */
const IDLE_MS = 5000;

/** How many jobs run at the same time (WORKER_CONCURRENCY, default 1). */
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

/** One failing step never stops the others. */
async function step<T>(name: string, work: () => Promise<T>): Promise<T | undefined> {
  try {
    return await work();
  } catch (err) {
    console.error(`[cron] ${name}`, err);
  }
}

let schedules_running = false;

/** Stale jobs, due feed syncs, scheduled publishing, old uploads and the daily backup. */
export async function run_schedules() {
  if (schedules_running) return; // the last minute's run is still busy
  schedules_running = true;
  try {
    const recovered = await step("stale jobs", () => recover_stale_jobs());
    if (recovered) console.log(`[worker] requeued ${recovered} stale job(s)`);
    await step("feeds", enqueue_due_feed_syncs);
    await step("schedules", apply_scheduled_statuses);
    const swept = await step("uploads", () => sweep_old_uploads());
    if (swept) console.log(`[worker] removed ${swept} unused upload(s)`);
    const backup = await step("backup", () => back_up_daily());
    if (backup) console.log(`[worker] database backed up to backups/${backup}`);
  } finally {
    schedules_running = false;
  }
}

export async function start_worker(): Promise<() => Promise<void>> {
  let stopping = false;
  const loop_count = worker_concurrency();

  // Only this process has the database open, so a job still "running" belongs to a process that
  // is gone: requeue it now.
  const recovered = await recover_stale_jobs(0);
  console.log(
    `[worker] started · ${loop_count} job loop(s) · db ${DB_LABEL} · files ${STORAGE_LABEL}` + (recovered ? ` · requeued ${recovered} stale job(s)` : ""),
  );

  const cron_task = schedule("* * * * *", run_schedules);
  void run_schedules(); // what came due while the app was off, and today's backup

  const job_loop = async () => {
    while (!stopping) {
      const woken = wait_for_job(IDLE_MS); // listening before the look, so a job added meanwhile is not missed
      const did_work = await run_one_job().catch((err) => {
        console.error("[worker] loop error", err);
        return false;
      });
      if (!did_work) await woken;
      else wake_worker(); // its workspace has room again: another loop may take a job that waited for it
    }
  };
  const loops = Array.from({ length: loop_count }, job_loop);

  return async () => {
    stopping = true;
    cron_task.stop();
    await Promise.all(loops);
  };
}
