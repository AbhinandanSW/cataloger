import os from "node:os";
import path from "node:path";
import { rmSync } from "node:fs";
import { afterAll } from "vitest";

// Each test file gets its own in-memory Postgres (PGlite) and storage folder (set before db/client loads).
delete process.env.DATABASE_URL;
process.env.PGLITE_DIR = "memory://";
// New workspaces get every feature unless a test sets a plan (tests/plans.test.ts covers limits).
process.env.DEFAULT_PLAN ??= "agency";
const storage_dir = path.join(os.tmpdir(), `flipbook-test-storage-${process.pid}-${crypto.randomUUID()}`);
process.env.STORAGE_DIR = storage_dir;

const { run_migrations } = await import("@/server/db/migrate");
await run_migrations();

afterAll(async () => {
  const { close_db } = await import("@/server/db/client");
  await close_db();
  rmSync(storage_dir, { recursive: true, force: true });
});
