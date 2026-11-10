import { defineConfig } from "drizzle-kit";

// Only used by `npm run db:generate` to turn db/schema.ts into SQL migration files.
// Migrations are applied by db/migrate.ts (embedded PGlite or DATABASE_URL).
export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema.ts",
  out: "./db/migrations",
});
