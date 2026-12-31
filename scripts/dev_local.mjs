#!/usr/bin/env node
/**
 * Development: `npm run dev` (add `-- --port 4000` for another port, `-- --lan` to open it to
 * your own network). Prepares the database, then runs `next dev` with the worker inside it.
 */
import { banner, bin, local_setup, port, run } from "./local_env.mjs";

const setup = local_setup();
try {
  // Migrations, data of an earlier version, the demo account. The database is free until next dev opens it.
  await run(setup.env, bin("tsx"), ["server/db/seed.ts"], "Preparing the database");
  banner("WizCatalog · development", setup);
  await run(setup.env, bin("next"), ["dev", "-p", String(port), "-H", setup.host], "Starting next dev");
} catch (err) {
  console.error(`\n✖ ${err.message}`);
  process.exit(1);
}
