import { EventEmitter } from "node:events";
import { db, schema } from "@/server/db/client";
import { JOB_PRIORITY, type JobType } from "@/types/enums";

/**
 * Adds a job to the queue in the database and wakes the worker, which runs in this same process
 * (instrumentation.ts), so a job starts within milliseconds. SERVER ONLY.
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

// On globalThis: the API routes and the worker are separate bundles with their own copy of this module.
const signal = ((globalThis as unknown as { __wizcatalog_jobs?: EventEmitter }).__wizcatalog_jobs ??= new EventEmitter().setMaxListeners(0));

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
  wake_worker();
  return job;
}

/** Tells idle job loops to look at the queue now. */
export const wake_worker = () => void signal.emit("job");

/** Resolves on the next wake_worker(), or after `ms` (retries and scheduled jobs come due on their own). */
export function wait_for_job(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.off("job", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.on("job", done);
  });
}
