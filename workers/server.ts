import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { closeDb, DATABASE_URL, DB_LABEL } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { STORAGE_LABEL } from "@/utils/server/storage";
import { recoverStaleJobs } from "./queue";
import { drain, runSchedules } from "./runner";

/**
 * The worker as a small HTTP service that works when woken, for hosts that start and stop it
 * on demand (Render Free, Cloudflare Containers). `npm run worker:http`.
 *
 *   POST /run    run queued jobs until the queue is empty (the website calls this right after
 *                it queues a job)
 *   POST /tick   feed syncs and scheduled publishing that are due, then queued jobs (cron)
 *   GET  /health status and any setup problem, no secret needed
 *
 * Requests answer at once (202); the work carries on in the background. Calls that arrive
 * while work is running join it instead of starting a second run.
 * Every call except /health needs `Authorization: Bearer <WORKER_SECRET>`.
 *
 * Start-up never exits on a setup problem (missing setting, database unreachable): the
 * service keeps answering /health with the problem, logs it, and retries every 30 seconds,
 * so the host shows it as running and the reason is easy to find.
 */

const PORT = Number(process.env.PORT ?? 8080);
const SECRET = process.env.WORKER_SECRET ?? "";
const RETRY_MS = 30_000;

let ready = false;
let problem: string | null = null;
let running: Promise<void> | null = null;
let again = false;
let lastRun: { at: string; jobs: number } | null = null;

function work(withSchedules: boolean) {
  if (!ready) return Promise.resolve(); // start-up runs it once the database is ready
  if (running) {
    again = true; // a job may have been queued after the current run looked; look once more
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (withSchedules) {
        // A worker stopped mid-job leaves the job "running"; give it back to the queue.
        const recovered = await recoverStaleJobs().catch(() => 0);
        if (recovered) console.log(`[worker] requeued ${recovered} stale job(s)`);
        await runSchedules();
      }
      const jobs = await drain();
      lastRun = { at: new Date().toISOString(), jobs };
      if (jobs) console.log(`[worker] ran ${jobs} job(s)`);
    } while (again);
  })()
    .catch((err) => console.error("[worker] run failed", err))
    .finally(() => (running = null));
  return running;
}

function authorized(header: string | undefined) {
  if (SECRET.length < 24) return false;
  const given = Buffer.from(header?.replace(/^Bearer /, "") ?? "");
  const want = Buffer.from(SECRET);
  return given.length === want.length && timingSafeEqual(given, want);
}

/** Readable reason for a failed database connection (never includes the password). */
function describeDbError(err: unknown): string {
  const e = err as { message?: string; code?: string; cause?: { message?: string; code?: string } };
  const code = e.cause?.code ?? e.code;
  const msg = e.cause?.message ?? e.message ?? String(err);
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return `Database host not found: check DATABASE_URL (${msg})`;
  if (code === "ECONNREFUSED" || code === "ETIMEDOUT") return `Cannot reach the database: check DATABASE_URL, or resume the Supabase project if it is paused (${msg})`;
  if (/password authentication failed/i.test(msg)) return "Wrong database password in DATABASE_URL (Supabase > Project Settings > Database to reset it)";
  if (/Tenant or user not found/i.test(msg)) return "DATABASE_URL user is wrong: copy the pooler connection string from Supabase > Connect";
  return msg.split("\n")[0].slice(0, 300);
}

/** Settings check, then database tables (migrations), then the first run. Retries until it works. */
async function startUp() {
  if (!DATABASE_URL) {
    problem = "DATABASE_URL is not set. Use Supabase's Session pooler connection string (Supabase > Connect).";
  } else {
    try {
      await runMigrations(); // creates or updates the tables; safe to repeat
      const recovered = await recoverStaleJobs();
      ready = true;
      problem = SECRET.length < 24 ? "WORKER_SECRET is missing or shorter than 24 characters: wake-ups are refused until it is set." : null;
      console.log(`[worker] ready · db ${DB_LABEL} · files ${STORAGE_LABEL}${recovered ? ` · requeued ${recovered} stale job(s)` : ""}`);
      // A sleeping host starts this process because a wake-up arrived, and that request can be
      // lost while it boots; so look at the queue and schedules straight away.
      void work(true);
      return;
    } catch (err) {
      problem = describeDbError(err);
    }
  }
  console.error(`[worker] not ready: ${problem} (retrying in ${RETRY_MS / 1000} s)`);
  setTimeout(() => void startUp(), RETRY_MS).unref();
}

const server = createServer((req, res) => {
  const send = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (req.method === "GET" && (req.url === "/health" || req.url === "/")) {
    return send(200, { ok: ready && !problem, ready, problem, busy: !!running, lastRun, files: STORAGE_LABEL });
  }
  if (req.method !== "POST" || (req.url !== "/run" && req.url !== "/tick")) return send(404, { error: "not_found" });
  if (!authorized(req.headers.authorization)) return send(401, { error: "unauthorized" });
  void work(req.url === "/tick");
  send(202, { ok: true, ready });
});

server.listen(PORT, () => {
  console.log(`[worker] listening on :${PORT}`);
  void startUp();
});

const shutdown = () => {
  console.log("[worker] stopping…");
  server.close();
  void Promise.resolve(running)
    .then(() => closeDb())
    .finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 30_000).unref(); // the queue requeues a job cut off mid-way
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
