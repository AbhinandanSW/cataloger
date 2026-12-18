import type { JobType } from "@/types/enums";
import { detect_hotspots } from "./hotspots/auto_hotspots";
import { build_catalog } from "./catalog_build";
import { sync_feed } from "./feed_sync";
import { convert_chunk } from "./pdf/convert_chunk";
import { finalize_pdf } from "./pdf/finalize_pdf";
import { process_pdf } from "./pdf/process_pdf";
import { claim_next_job, complete_job, type ClaimedJob } from "@/worker/queue";

/** Job type -> handler. A handler may return a result that is stored on the job row. */
export const handlers: Record<JobType, (job: ClaimedJob) => Promise<Record<string, unknown> | void>> = {
  "pdf.process": process_pdf,
  "pdf.chunk": convert_chunk,
  "pdf.finalize": finalize_pdf,
  "feed.sync": sync_feed,
  "hotspots.detect": detect_hotspots,
  "catalog.build": build_catalog,
};

/** Runs every queued job now, in this process (tests, scripts). */
export async function drain_jobs() {
  for (let job = await claim_next_job(); job; job = await claim_next_job()) {
    await complete_job(job, await handlers[job.type](job));
  }
}
