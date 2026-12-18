import { DATABASE_URL, db, schema } from "@/server/db/client";
import { describe_db_error } from "@/server/db/diagnose";
import { STORAGE_LABEL } from "@/server/services/storage";
import { count, eq } from "drizzle-orm";
import { json } from "@/server/http/responses";

/**
 * GET /health — Is the site set up? Database reachable and its tables present, where files go.
 * On a problem: 503 with a plain-language `problem` (no secrets), so a new deployment can be
 * checked by opening /api/internal/health in a browser.
 */
export async function check_health(): Promise<Response> {
  const files = STORAGE_LABEL.startsWith("local") ? "local folder" : STORAGE_LABEL.split(" ")[0];
  const setup = {
    database: DATABASE_URL ? "postgres" : "embedded postgres",
    files,
    worker: process.env.WORKER_WAKE_URL ? "wakes on new jobs" : "polls the queue",
    email: process.env.SMTP_HOST ? "smtp" : process.env.RESEND_API_KEY ? "resend" : "console only",
  };
  try {
    const [row] = await db.select({ queued: count() }).from(schema.jobs).where(eq(schema.jobs.status, "queued"));
    const problem =
      process.env.VERCEL && files === "local folder"
        ? "File storage is not set up: add SUPABASE_SECRET_KEY (with NEXT_PUBLIC_SUPABASE_URL) in Vercel, then redeploy."
        : null;
    return json(
      { ok: !problem, problem, ...setup, queuedJobs: row?.queued ?? 0, time: new Date().toISOString() },
      { status: problem ? 503 : 200 },
    );
  } catch (err) {
    console.error("[health]", err);
    return json({ ok: false, problem: describe_db_error(err), ...setup, time: new Date().toISOString() }, { status: 503 });
  }
}
