import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { close_db, DATABASE_URL, DB_LABEL } from "@/server/db/client";
import { describe_db_error } from "@/server/db/diagnose";
import { run_migrations } from "@/server/db/migrate";
import { STORAGE_LABEL } from "@/server/services/storage";
import { drain, run_schedules, worker_concurrency } from "./runner";

/**
 * The worker as a small HTTP service that works when woken, for hosts that start and stop it
 * on demand (Render Free, Cloudflare Containers). `npm run worker:http`.
 *
 *   POST /run    run queued jobs until the queue is empty (the website calls this right after
 *                it queues a job)
 *   POST /tick   stale jobs, feed syncs and scheduled publishing that are due (even while jobs
 *                run), then queued jobs (cron)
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
let ticking: Promise<void> | null = null;
let last_run: { at: string; jobs: number } | null = null;

/** Runs queued jobs until the queue is empty. A call while it runs makes it look once more. */
function work() {
  if (!ready) return Promise.resolve(); // start-up runs it once the database is ready
  if (running) {
    again = true; // a job may have been queued after the current run looked; look once more
    return running;
  }
  running = (async () => {
    do {
      again = false;
      const jobs = await drain();
      last_run = { at: new Date().toISOString(), jobs };
      if (jobs) console.log(`[worker] ran ${jobs} job(s)`);
    } while (again);
  })()
    .catch((err) => console.error("[worker] run failed", err))
    .finally(() => (running = null));
  return running;
}

/**
 * Schedules (stale jobs, feed syncs, scheduled publishing) run on their own, next to any jobs
 * already running, so a long PDF never holds them back; then queued jobs, including any the
 * schedules just added.
 */
function tick() {
  if (!ready) return;
  ticking ??= run_schedules()
    .catch((err) => console.error("[worker] schedules failed", err))
    .finally(() => (ticking = null));
  void ticking.then(() => work());
}

function authorized(header: string | undefined) {
  if (SECRET.length < 24) return false;
  const given = Buffer.from(header?.replace(/^Bearer /, "") ?? "");
  const want = Buffer.from(SECRET);
  return given.length === want.length && timingSafeEqual(given, want);
}

/** Settings check, then database tables (migrations), then the first run. Retries until it works. */
async function start_up() {
  if (!DATABASE_URL) {
    problem = "DATABASE_URL is not set. Use Supabase's Session pooler connection string (Supabase > Connect).";
  } else if (STORAGE_LABEL.startsWith("local") && !process.env.WORKER_ALLOW_LOCAL_FILES) {
    // The website keeps files in shared storage; a worker on its own disk cannot see them, and
    // every job would fail. Wait (jobs stay queued) until storage is configured.
    problem =
      "File storage is not set up: add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (the same values as on Vercel). Jobs wait until then.";
  } else {
    try {
      await run_migrations(); // creates or updates the tables; safe to repeat
      ready = true;
      problem = SECRET.length < 24 ? "WORKER_SECRET is missing or shorter than 24 characters: wake-ups are refused until it is set." : null;
      console.log(`[worker] ready · db ${DB_LABEL} · files ${STORAGE_LABEL} · ${worker_concurrency()} job(s) at a time`);
      // A sleeping host starts this process because a wake-up arrived, and that request can be
      // lost while it boots; so look at the schedules and the queue straight away.
      tick();
      return;
    } catch (err) {
      problem = describe_db_error(err);
    }
  }
  console.error(`[worker] not ready: ${problem} (retrying in ${RETRY_MS / 1000} s)`);
  setTimeout(() => void start_up(), RETRY_MS).unref();
}

const server = createServer((req, res) => {
  const send = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (req.method === "GET" && (req.url === "/health" || req.url === "/")) {
    return send(200, { ok: ready && !problem, ready, problem, busy: !!running, lastRun: last_run, files: STORAGE_LABEL });
  }
  if (req.method !== "POST" || (req.url !== "/run" && req.url !== "/tick")) return send(404, { error: "not_found" });
  if (!authorized(req.headers.authorization)) return send(401, { error: "unauthorized" });
  if (req.url === "/tick") tick();
  else void work();
  send(202, { ok: true, ready });
});

server.listen(PORT, () => {
  console.log(`[worker] listening on :${PORT}`);
  void start_up();
});

const shutdown = () => {
  console.log("[worker] stopping…");
  server.close();
  void Promise.resolve(running)
    .then(() => close_db())
    .finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 30_000).unref(); // the queue requeues a job cut off mid-way
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
