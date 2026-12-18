import path from "node:path";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { close_db, DATABASE_URL, db, DB_LABEL } from "./client";

/**
 * Applies SQL files from server/db/migrations (created by `npm run db:generate`).
 * Safe to run repeatedly. CLI: `npm run db:migrate`. Also used by the test setup and,
 * with the embedded database, by instrumentation.ts when the dev server starts.
 */
export async function run_migrations() {
  const migrations_folder = path.join(process.cwd(), "server", "db", "migrations");
  // Both drivers run each migration file in a transaction and record it in drizzle.__drizzle_migrations.
  if (DATABASE_URL) await migratePostgres(db as never, { migrationsFolder: migrations_folder });
  else await migratePglite(db as never, { migrationsFolder: migrations_folder });
}

const is_cli = /migrate\.ts$/.test(process.argv[1] ?? "");
if (is_cli) {
  run_migrations()
    .then(async () => {
      console.log(`Migrations applied to ${DB_LABEL}`);
      await close_db();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
