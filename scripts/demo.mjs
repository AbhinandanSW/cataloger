#!/usr/bin/env node
/**
 * A demo with sample data: `npm run demo` (same options as `npm start`). It has a database and
 * files of its own in local/demo, uses no outside service whatever .env says, and is open to
 * your own network, so you can show it on a phone. To share it, start a tunnel and pass its
 * address: DEMO_URL=https://… npm run demo.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { banner, bin, has_flag, local_setup, port, root, run } from "./local_env.mjs";

const setup = local_setup({
  data_dir: "local/demo",
  lan: true,
  overrides: { DB_FILE: "", STORAGE_DIR: "", S3_ENDPOINT: "", S3_BUCKET: "", FILES_PUBLIC_URL: "", SMTP_HOST: "", ALLOWED_HOSTS: "", APP_URL: process.env.DEMO_URL || "" },
});
const env = { ...setup.env, NODE_ENV: "production" };
const reuse = has_flag("no-build") && existsSync(path.join(root, ".next", "BUILD_ID"));

try {
  await run(env, bin("tsx"), ["server/db/seed.ts"], "Preparing the demo database");
  await run(env, bin("tsx"), ["scripts/demo-data.ts"], "Adding the sample catalog and products (first run only)");
  if (!reuse) await run(env, bin("next"), ["build"], "Building the app");
  banner("WizCatalog · demo", setup);
  await run(env, bin("next"), ["start", "-p", String(port), "-H", setup.host], "Starting the demo");
} catch (err) {
  console.error(`\n✖ ${err.message}`);
  process.exit(1);
}
