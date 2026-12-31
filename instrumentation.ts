/**
 * Runs once when the Next.js server starts: brings the database up to date and starts the
 * background worker in this process. It converts PDFs, syncs feeds and applies schedules. Only
 * this process opens the SQLite file, so there is no separate worker to run.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") return;

  const g = globalThis as unknown as { __wizcatalog_worker?: boolean };
  if (g.__wizcatalog_worker) return; // already running (hot reload)
  g.__wizcatalog_worker = true;

  const { run_migrations } = await import("./server/db/migrate");
  await run_migrations();
  const { start_worker } = await import("./worker/runner");
  await start_worker();
}
