import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { closeDb, DATABASE_URL, DB_LABEL } from "@/db/client";
import { STORAGE_LABEL } from "@/utils/server/storage";
import { recoverStaleJobs } from "./queue";
import { drain, runSchedules } from "./runner";

/**
 * The worker as a small HTTP service that works when woken, for hosts that start and stop
 * containers on demand (Cloudflare Containers; see cloudflare/). `npm run worker:http`.
 *
 *   POST /run    run queued jobs until the queue is empty (the website calls this, through the
 *                Cloudflare Worker, right after it queues a job)
 *   POST /tick   feed syncs and scheduled publishing that are due, then queued jobs (cron)
 *   GET  /health status, no secret needed
 *
 * Requests answer at once (202); the work carries on in the background. Calls that arrive
 * while work is running join it instead of starting a second run.
 * Every call except /health needs `Authorization: Bearer <WORKER_SECRET>`.
 */

const PORT = Number(process.env.PORT ?? 8080);
const SECRET = process.env.WORKER_SECRET ?? "";

let running: Promise<void> | null = null;
let again = false;
let lastRun: { at: string; jobs: number } | null = null;

function work(withSchedules: boolean) {
  if (running) {
    again = true; // a job may have been queued after the current run looked; look once more
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (withSchedules) {
        // A container stopped mid-job leaves the job "running"; give it back to the queue.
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
  if (!SECRET) return false;
  const given = Buffer.from(header?.replace(/^Bearer /, "") ?? "");
  const want = Buffer.from(SECRET);
  return given.length === want.length && timingSafeEqual(given, want);
}

async function main() {
  if (!DATABASE_URL) throw new Error("The HTTP worker needs DATABASE_URL (a shared Postgres database).");
  if (SECRET.length < 24) throw new Error("Set WORKER_SECRET to a random string of at least 24 characters.");
  const recovered = await recoverStaleJobs();
  console.log(`[worker] http on :${PORT} · db ${DB_LABEL} · files ${STORAGE_LABEL}${recovered ? ` · requeued ${recovered} stale job(s)` : ""}`);

  const server = createServer((req, res) => {
    const send = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (req.method === "GET" && req.url === "/health") return send(200, { ok: true, busy: !!running, lastRun });
    if (req.method !== "POST" || (req.url !== "/run" && req.url !== "/tick")) return send(404, { error: "not_found" });
    if (!authorized(req.headers.authorization)) return send(401, { error: "unauthorized" });
    void work(req.url === "/tick");
    send(202, { ok: true, busy: true });
  });
  server.listen(PORT);
  // A free host that sleeps (Render) starts this process because a wake-up arrived, and that
  // request can be lost while it boots; so look at the queue and schedules straight away.
  void work(true);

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
}

main().catch((err) => {
  console.error("[worker]", err);
  process.exit(1);
});
