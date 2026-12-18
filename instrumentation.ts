/**
 * Runs once when the Next.js server starts.
 *
 * With the embedded database (no DATABASE_URL: local development) only this process can open
 * the database, so the background worker runs in here: it converts PDFs, syncs feeds and
 * applies schedules. With a shared Postgres (Supabase) the worker is its own service and the
 * website (e.g. on Vercel) never runs jobs itself.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.DATABASE_URL || process.env.NODE_ENV === "test") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const g = globalThis as unknown as { __flipbookWorker?: boolean };
  if (g.__flipbookWorker) return; // already running (hot reload)
  g.__flipbookWorker = true;

  const { run_migrations } = await import("./server/db/migrate");
  await run_migrations();
  const { start_worker } = await import("./worker/runner");
  await start_worker("inside next, embedded database");
}
