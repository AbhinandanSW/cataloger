#!/usr/bin/env node
/**
 * The local product: `npm run start:local` (add `-- --port 4000` for another port, `-- --no-build`
 * to reuse the last build). Builds the app and runs `next start` with the local environment from
 * scripts/local_env.mjs: local database and files, the worker inside the app, no cloud services,
 * no email service and no plan limits.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { banner, bin, local_env, local_port, LOCAL_HOST, root, run } from "./local_env.mjs";

const port = local_port();
const env = { ...local_env(port), NODE_ENV: "production" };
const reuse = process.argv.includes("--no-build") && existsSync(path.join(root, ".next", "BUILD_ID"));

try {
  await run(env, bin("tsx"), ["server/db/seed.ts"], "Preparing the local database (local/db)");
  if (!reuse) await run(env, bin("next"), ["build"], "Building the app");
  banner("Local product (no cloud services)", port, env);
  await run(env, bin("next"), ["start", "-p", String(port), "-H", LOCAL_HOST], "Starting the app");
} catch (err) {
  console.error(`\n✖ ${err.message}`);
  process.exit(1);
}
