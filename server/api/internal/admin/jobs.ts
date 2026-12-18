import { sql } from "drizzle-orm";
import { db, query } from "@/server/db/client";
import { json, not_found } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { is_platform_admin } from "@/server/services/plan";
import type { JobsStatusResponse } from "@/types/api";

/**
 * Memory of this server process, sampled twice a second from the first request on. With the
 * embedded database the worker runs in here, so the peak shows what PDF jobs cost.
 */
let peak_rss = process.memoryUsage().rss;
let sampler: NodeJS.Timeout | null = null;
function start_sampler() {
  if (sampler) return;
  sampler = setInterval(() => (peak_rss = Math.max(peak_rss, process.memoryUsage().rss)), 500);
  sampler.unref();
}

type CountRow = { status: string; type: string; n: number };
type JobRow = {
  id: string;
  type: string;
  status: string;
  attempts: number;
  max_attempts: number;
  workspace: string | null;
  publication: string | null;
  processing_progress: number | null;
  page_count: number | null;
  seconds: number | null;
  last_error: string | null;
};

/**
 * GET /admin/jobs — The job queue for `npm run jobs` and the load test: counts by status and
 * type, every queued or running job (plus failures of the last hour) with its workspace and
 * PDF progress, and this process's memory. Platform admins only; others get 404.
 */
export async function get_jobs_status({ user }: AuthedContext): Promise<Response> {
  if (!is_platform_admin(user.email)) throw not_found("Page");
  start_sampler();

  const counts = await query<CountRow>(db, sql`SELECT status, type, count(*)::int AS n FROM jobs GROUP BY status, type ORDER BY status, type`);

  const jobs = await query<JobRow>(
    db,
    sql`SELECT j.id, j.type, j.status, j.attempts, j.max_attempts, j.last_error,
               w.slug AS workspace, p.name AS publication, p.processing_progress, p.page_count,
               extract(epoch FROM now() - coalesce(j.locked_at, j.run_at))::int AS seconds
          FROM jobs j
          LEFT JOIN publications p ON p.id = j.payload->>'publicationId'
          LEFT JOIN workspaces w ON w.id = p.workspace_id
         WHERE j.status IN ('queued', 'running')
            OR (j.status = 'failed' AND j.updated_at > now() - interval '1 hour')
         ORDER BY j.status DESC, j.run_at
         LIMIT 200`,
  );

  const memory = process.memoryUsage();
  peak_rss = Math.max(peak_rss, memory.rss);
  const body: JobsStatusResponse = {
    counts,
    jobs: jobs.map((j) => ({
      id: j.id,
      type: j.type,
      status: j.status,
      attempts: j.attempts,
      maxAttempts: j.max_attempts,
      workspace: j.workspace,
      publication: j.publication,
      pagesDone: j.processing_progress,
      pageCount: j.page_count,
      seconds: j.seconds,
      lastError: j.last_error,
    })),
    memory: { rssMb: Math.round(memory.rss / 1048576), peakRssMb: Math.round(peak_rss / 1048576), heapMb: Math.round(memory.heapUsed / 1048576) },
    time: new Date().toISOString(),
  };
  return json(body);
}
