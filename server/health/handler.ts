import { eq, count } from "drizzle-orm";
import { DATABASE_URL, db, schema } from "@/db/client";
import { json } from "../_lib/http";

/** GET /health — Liveness check: database reachable, queued job count. */
export async function check(): Promise<Response> {
  const [row] = await db.select({ queued: count() }).from(schema.jobs).where(eq(schema.jobs.status, "queued"));
  return json({ ok: true, db: DATABASE_URL ? "postgres" : "embedded postgres", queuedJobs: row?.queued ?? 0, time: new Date().toISOString() });
}
