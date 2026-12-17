import { closeDb, DATABASE_URL } from "@/server/db/client";
import { startWorker } from "./runner";

/**
 * Background worker as its own process (`npm run worker`, or `npm run dev` with DATABASE_URL).
 * With the embedded database the worker runs inside the Next.js server instead
 * (instrumentation.ts), because only one process can open PGlite.
 */

async function main() {
  if (!DATABASE_URL) {
    console.log("[worker] No DATABASE_URL: with the embedded database the worker runs inside `next dev` (instrumentation.ts).");
    process.exit(0);
  }
  const stop = await startWorker("own process");
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    console.log("[worker] stopping…");
    void stop()
      .then(() => closeDb())
      .finally(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref(); // a long PDF job does not block shutdown forever
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main();
