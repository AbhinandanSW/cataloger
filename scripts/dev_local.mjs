#!/usr/bin/env node
/**
 * Fully local development: `npm run dev:local` (add `-- --port 4000` for another port).
 * Runs `next dev` with the local environment from scripts/local_env.mjs.
 */
import { banner, bin, local_env, local_port, LOCAL_HOST, run } from "./local_env.mjs";

const port = local_port();
const env = local_env(port);

try {
  // Migrations + the demo account (skipped when it exists). The database is free until next dev opens it.
  await run(env, bin("tsx"), ["server/db/seed.ts"], "Preparing the local database (local/db)");
  banner("Local development (no cloud services)", port, env);
  await run(env, bin("next"), ["dev", "-p", String(port), "-H", LOCAL_HOST], "Starting next dev");
} catch (err) {
  console.error(`\n✖ ${err.message}`);
  process.exit(1);
}
