import os from "node:os";
import path from "node:path";
import { rmSync } from "node:fs";
import { afterAll } from "vitest";

// Each test file gets its own in-memory Postgres (PGlite) and storage folder (set before db/client loads).
delete process.env.DATABASE_URL;
process.env.PGLITE_DIR = "memory://";
// New workspaces get every feature unless a test sets a plan (tests/plans.test.ts covers limits).
process.env.DEFAULT_PLAN ??= "agency";
const storageDir = path.join(os.tmpdir(), `flipbook-test-storage-${process.pid}-${crypto.randomUUID()}`);
process.env.STORAGE_DIR = storageDir;

const { runMigrations } = await import("@/server/db/migrate");
await runMigrations();

afterAll(async () => {
  const { closeDb } = await import("@/server/db/client");
  await closeDb();
  rmSync(storageDir, { recursive: true, force: true });
});
