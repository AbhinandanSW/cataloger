import path from "node:path";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { closeDb, DATABASE_URL, db, DB_LABEL } from "./client";

/**
 * Applies SQL files from server/db/migrations (created by `npm run db:generate`).
 * Safe to run repeatedly. CLI: `npm run db:migrate`. Also used by the test setup and,
 * with the embedded database, by instrumentation.ts when the dev server starts.
 */
export async function runMigrations() {
  const migrationsFolder = path.join(process.cwd(), "server", "db", "migrations");
  // Both drivers run each migration file in a transaction and record it in drizzle.__drizzle_migrations.
  if (DATABASE_URL) await migratePostgres(db as never, { migrationsFolder });
  else await migratePglite(db as never, { migrationsFolder });
}

const isCli = /migrate\.ts$/.test(process.argv[1] ?? "");
if (isCli) {
  runMigrations()
    .then(async () => {
      console.log(`Migrations applied to ${DB_LABEL}`);
      await closeDb();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
