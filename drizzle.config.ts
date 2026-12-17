import { defineConfig } from "drizzle-kit";

// Only used by `npm run db:generate` to turn server/db/schema.ts into SQL migration files.
// Migrations are applied by server/db/migrate.ts (embedded PGlite or DATABASE_URL).
export default defineConfig({
  dialect: "postgresql",
  schema: "./server/db/schema.ts",
  out: "./server/db/migrations",
});
