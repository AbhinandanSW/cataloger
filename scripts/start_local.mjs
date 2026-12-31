#!/usr/bin/env node
/**
 * The app itself: `npm start` builds it and runs it (add `-- --no-build` to reuse the last
 * build, `-- --port 4000` for another port, `-- --lan` to open it to your own network).
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { banner, bin, has_flag, local_setup, port, root, run } from "./local_env.mjs";

const setup = local_setup();
const env = { ...setup.env, NODE_ENV: "production" };
const reuse = has_flag("no-build") && existsSync(path.join(root, ".next", "BUILD_ID"));

try {
  await run(env, bin("tsx"), ["server/db/seed.ts"], "Preparing the database");
  if (!reuse) await run(env, bin("next"), ["build"], "Building the app");
  banner("WizCatalog", setup);
  await run(env, bin("next"), ["start", "-p", String(port), "-H", setup.host], "Starting the app");
} catch (err) {
  console.error(`\n✖ ${err.message}`);
  process.exit(1);
}
