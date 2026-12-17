import type { JobType } from "@/types/enums";
import { detectHotspots } from "./autoHotspots";
import { buildCatalog } from "./catalogBuild";
import { syncFeed } from "./feedSync";
import { processPdf } from "./pdf";
import { claimNextJob, completeJob, type ClaimedJob } from "./queue";

/** Job type -> handler. A handler may return a result that is stored on the job row. */
export const handlers: Record<JobType, (job: ClaimedJob) => Promise<Record<string, unknown> | void>> = {
  "pdf.process": processPdf,
  "feed.sync": syncFeed,
  "hotspots.detect": detectHotspots,
  "catalog.build": buildCatalog,
};

/** Runs every queued job now, in this process (tests, scripts). */
export async function drainJobs() {
  for (let job = await claimNextJob(); job; job = await claimNextJob()) {
    await completeJob(job.id, await handlers[job.type](job));
  }
}
