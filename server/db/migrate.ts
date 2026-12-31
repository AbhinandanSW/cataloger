import path from "node:path";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { close_db, db, DB_LABEL, execute_script, query } from "./client";

/**
 * Applies the SQL files in server/db/migrations (created by `npm run db:generate`), each in a
 * transaction, and records them in `migrations`. Safe to run repeatedly. Runs when the server
 * starts (instrumentation.ts), in the test setup, and as `npm run db:migrate`.
 */
export async function run_migrations() {
  const files = readMigrationFiles({ migrationsFolder: path.join(process.cwd(), "server", "db", "migrations") });
  execute_script("CREATE TABLE IF NOT EXISTS migrations (hash TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  const done = new Set((await query<{ hash: string }>(sql`SELECT hash FROM migrations`)).map((r) => r.hash));
  for (const file of files) {
    if (done.has(file.hash)) continue;
    await db.transaction(async (tx) => {
      for (const statement of file.sql) if (statement.trim()) execute_script(statement);
      await tx.run(sql`INSERT INTO migrations (hash, applied_at) VALUES (${file.hash}, ${Date.now()})`);
    });
  }
}

const is_cli = /migrate\.ts$/.test(process.argv[1] ?? "");
if (is_cli) {
  run_migrations()
    .then(async () => {
      await close_db();
      console.log(`Migrations applied to ${DB_LABEL}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
