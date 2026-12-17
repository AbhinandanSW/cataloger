import { schedule } from "node-cron";
import { DB_LABEL } from "@/server/db/client";
import { STORAGE_LABEL } from "@/server/services/storage";
import { enqueueDueFeedSyncs } from "./jobs/feed_sync";
import { handlers } from "./jobs";
import { claimNextJob, completeJob, failJob, recoverStaleJobs } from "./queue";
import { applyScheduledStatuses } from "./schedules";

/**
 * The background worker, in two shapes:
 *  - startWorker: a long-running loop that polls the job queue every second and runs the
 *    minute-by-minute schedules (own process on a server, or inside `next dev` with the
 *    embedded database).
 *  - runOneJob / runSchedules / drain: the same work on demand, for a worker that sleeps
 *    between wake-ups (Cloudflare Containers, see workers/server.ts).
 */

const POLL_MS = 1000;

/** Claims and runs one queued job. Returns false when the queue is empty. */
export async function runOneJob(): Promise<boolean> {
  const job = await claimNextJob();
  if (!job) return false;
  const started = Date.now();
  try {
    const result = await handlers[job.type](job);
    await completeJob(job.id, result);
    console.log(`[worker] ${job.type} ${job.id} done in ${Date.now() - started} ms`);
  } catch (err) {
    const final = await failJob(job, err);
    console.error(`[worker] ${job.type} ${job.id} failed (attempt ${job.attempts}${final ? ", giving up" : ", will retry"})`, err);
  }
  return true;
}

/** Feed syncs that are due, and publications scheduled to go live or back to draft. */
export async function runSchedules() {
  await enqueueDueFeedSyncs().catch((e) => console.error("[cron] feeds", e));
  await applyScheduledStatuses().catch((e) => console.error("[cron] schedules", e));
}

/** Runs jobs until the queue is empty. Returns how many ran. */
export async function drain(): Promise<number> {
  let n = 0;
  while (await runOneJob().catch((err) => (console.error("[worker] job error", err), false))) n++;
  return n;
}

export async function startWorker(where: string): Promise<() => Promise<void>> {
  let stopping = false;

  const recovered = await recoverStaleJobs();
  console.log(`[worker] started (${where}) · db ${DB_LABEL} · files ${STORAGE_LABEL}${recovered ? ` · requeued ${recovered} stale job(s)` : ""}`);

  const cronTask = schedule("* * * * *", runSchedules);

  const loop = (async () => {
    while (!stopping) {
      const didWork = await runOneJob().catch((err) => {
        console.error("[worker] loop error", err);
        return false;
      });
      if (!didWork) await new Promise((r) => setTimeout(r, POLL_MS));
    }
  })();

  return async () => {
    stopping = true;
    cronTask.stop();
    await loop;
  };
}
