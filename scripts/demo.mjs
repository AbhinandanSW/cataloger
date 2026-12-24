#!/usr/bin/env node
/**
 * Fast local demo: `npm run demo` (add `-- --no-build` to reuse the last build, `-- --port 4000`).
 *
 * Runs the production build on this computer with everything local, whatever .env says:
 *  - embedded Postgres in local/demo/db and files in local/demo/storage (separate from development)
 *  - the worker inside the app: PDFs convert on this computer's CPU, several pages at a time
 *  - no Supabase, no Render, no email service (emails are printed in this window)
 *  - every plan feature on; demo@flipbook.local is platform admin
 * Open it on this computer, on other devices in the same network, or share it with a tunnel
 * (see the message printed at start-up).
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const port = Number(args[args.indexOf("--port") + 1]) || 3000;
const build = !args.includes("--no-build") || !existsSync(path.join(".next", "BUILD_ID"));
const root = process.cwd();

// Empty values win over .env: Next.js and Node never override variables that are already set.
const env = {
  ...process.env,
  NODE_ENV: "production",
  DATABASE_URL: "",
  PGLITE_DIR: path.join(root, "local", "demo", "db"),
  STORAGE_DIR: path.join(root, "local", "demo", "storage"),
  S3_ENDPOINT: "",
  S3_BUCKET: "",
  SUPABASE_SECRET_KEY: "",
  SUPABASE_SERVICE_ROLE_KEY: "",
  WORKER_WAKE_URL: "",
  FILES_PUBLIC_URL: "",
  STORAGE_MAX_FILE_MB: "",
  SMTP_HOST: "",
  RESEND_API_KEY: "",
  APP_URL: process.env.DEMO_URL || `http://localhost:${port}`,
  DEFAULT_PLAN: "agency",
  PLATFORM_ADMIN_EMAILS: process.env.DEMO_ADMIN_EMAILS || "demo@flipbook.local",
  UV_THREADPOOL_SIZE: "8", // sharp encodes page images on this pool, shared by the PDF threads
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --disable-warning=MODULE_TYPELESS_PACKAGE_JSON`.trim(),
  NEXT_TELEMETRY_DISABLED: "1",
  // Checkout email code for demos: always 123456 (the reader shows it), no inbox needed.
  CHECKOUT_TEST_CODE: process.env.CHECKOUT_TEST_CODE || "123456",
};

const bin = (name) => path.join(root, "node_modules", ".bin", process.platform === "win32" ? `${name}.cmd` : name);

function run(cmd, cmdArgs, label) {
  return new Promise((resolve, reject) => {
    console.log(`\n▶ ${label}`);
    // Windows runs .cmd files through the shell: pass one quoted command line (all fixed values here).
    const child =
      process.platform === "win32"
        ? spawn(`"${cmd}" ${cmdArgs.join(" ")}`, { env, stdio: "inherit", shell: true })
        : spawn(cmd, cmdArgs, { env, stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${label} failed (exit ${code})`))));
  });
}

/** The demo password that server/db/seed.ts wrote next to the demo database. */
function demo_password() {
  try {
    return readFileSync(path.join(path.dirname(env.PGLITE_DIR), "demo-password.txt"), "utf8").trim();
  } catch {
    return "(see local/demo/demo-password.txt)";
  }
}

function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal)
    .map((a) => `http://${a.address}:${port}`);
}

/** Process id holding the demo database, if that process is still running. */
function runningDemoPid() {
  try {
    const pid = Number(readFileSync(`${env.PGLITE_DIR}.lock`, "utf8").trim());
    if (!pid || pid === process.pid) return null;
    process.kill(pid, 0); // throws if the process is gone
    return pid;
  } catch (err) {
    return err && err.code === "EPERM" ? -1 : null;
  }
}

const holder = runningDemoPid();
if (holder) {
  console.log(`
The demo is already running (process ${holder > 0 ? holder : "?"}), so there is nothing to start.
  Open it:   http://localhost:${port}  (or the port it was started with)
  Restart:   press Ctrl+C in the terminal where it runs, then npm run demo again.
`);
  process.exit(0);
}

try {
  await run(bin("tsx"), ["server/db/seed.ts"], "Preparing the demo database (local/demo/db)");
  await run(bin("tsx"), ["scripts/demo-data.ts"], "Adding the sample catalog and products (first run only)");
  if (build) await run(bin("next"), ["build"], "Building the app (about a minute; use --no-build next time)");
  console.log(`
────────────────────────────────────────────────────────────
  WizCatalog demo
  Open:      http://localhost:${port}
  ${lanAddresses().map((u) => `Same Wi-Fi: ${u}`).join("\n  ") || ""}
  Sign in:   demo@flipbook.local / ${demo_password()}
  Checkout:  the email code is ${env.CHECKOUT_TEST_CODE}
  Share it:  npx cloudflared tunnel --url http://localhost:${port}
             (prints a temporary https://….trycloudflare.com link)
  Stop:      Ctrl+C
────────────────────────────────────────────────────────────`);
  await run(bin("next"), ["start", "-p", String(port), "-H", "0.0.0.0"], "Starting");
} catch (err) {
  console.error(`\n✖ ${err.message}`);
  process.exit(1);
}
