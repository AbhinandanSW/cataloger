import os from "node:os";
import path from "node:path";
import { rmSync } from "node:fs";
import { afterAll } from "vitest";

// Each test file gets its own database file and storage folder (set before db/client loads).
const test_dir = path.join(os.tmpdir(), `wizcatalog-test-${process.pid}-${crypto.randomUUID()}`);
process.env.DB_FILE = path.join(test_dir, "app.db");
process.env.STORAGE_DIR = path.join(test_dir, "storage");

const { run_migrations } = await import("@/server/db/migrate");
await run_migrations();

afterAll(async () => {
  const { close_db } = await import("@/server/db/client");
  await close_db();
  rmSync(test_dir, { recursive: true, force: true });
});
