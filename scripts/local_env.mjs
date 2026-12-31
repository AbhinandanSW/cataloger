/**
 * Shared by `npm run dev`, `npm start` and `npm run demo`: settings from .env (all optional, see
 * .env.example) with everything on this computer by default.
 *  - the database is one SQLite file, files are in a folder next to it, and the worker runs
 *    inside the Next.js server, WORKER_CONCURRENCY jobs at once (default 3)
 *  - emails are printed in the console and saved to storage/outbox unless SMTP_HOST is set
 *  - the server listens on 127.0.0.1 and answers only requests for a loopback name
 *    (ALLOWED_HOSTS), which stops DNS rebinding. `-- --lan` opens it to your own network.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";

export const root = process.cwd();
if (existsSync(path.join(root, ".env"))) process.loadEnvFile(path.join(root, ".env")); // never overrides what is already set

const args = process.argv.slice(2);
export const has_flag = (name) => args.includes(`--${name}`);
export const port = Number(args[args.indexOf("--port") + 1]) || Number(process.env.PORT) || 3000;

const lan_addresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal)
    .map((a) => a.address);

/** The environment and address to serve with. `data_dir` holds the database and the files. */
export function local_setup({ data_dir = "local", lan = has_flag("lan"), overrides = {} } = {}) {
  const env = { ...process.env, ...overrides };
  const dir = path.join(root, data_dir);
  const app_url = env.APP_URL || `http://localhost:${port}`;
  const names = ["localhost", "127.0.0.1", "[::1]", new URL(app_url).hostname, ...(lan ? lan_addresses() : [])];
  return {
    host: lan ? "0.0.0.0" : "127.0.0.1",
    lan: lan ? lan_addresses().map((a) => `http://${a}:${port}`) : [],
    env: {
      ...env,
      DB_FILE: path.resolve(root, env.DB_FILE || path.join(dir, "app.db")),
      STORAGE_DIR: path.resolve(root, env.STORAGE_DIR || path.join(dir, "storage")),
      APP_URL: app_url,
      ALLOWED_HOSTS: env.ALLOWED_HOSTS || [...new Set(names)].join(","),
      WORKER_CONCURRENCY: env.WORKER_CONCURRENCY || "3",
      UV_THREADPOOL_SIZE: env.UV_THREADPOOL_SIZE || "8", // sharp encodes page images on this pool
      NEXT_TELEMETRY_DISABLED: "1",
    },
  };
}

export const bin = (name) => path.join(root, "node_modules", ".bin", process.platform === "win32" ? `${name}.cmd` : name);

export function run(env, cmd, cmd_args, label) {
  return new Promise((resolve, reject) => {
    if (label) console.log(`\n▶ ${label}`);
    // Windows runs .cmd files through the shell: pass one quoted command line (all fixed values here).
    const child =
      process.platform === "win32"
        ? spawn(`"${cmd}" ${cmd_args.join(" ")}`, { env, stdio: "inherit", shell: true })
        : spawn(cmd, cmd_args, { env, stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${label || cmd} failed (exit ${code})`))));
  });
}

export function banner(title, { env, lan }) {
  const storage = env.S3_ENDPOINT && env.S3_BUCKET ? `${env.S3_ENDPOINT}/${env.S3_BUCKET}` : path.relative(root, env.STORAGE_DIR);
  const lines = [
    title,
    `Open:      ${env.APP_URL}`,
    ...lan.map((url) => `Network:   ${url}`),
    `Sign in:   demo@flipbook.local / ${demo_password(env)}`,
    `Data:      ${path.relative(root, env.DB_FILE)} · files in ${storage}`,
    `Emails:    ${env.SMTP_HOST ? env.SMTP_HOST : "printed here and saved to storage/outbox"}`,
    `Stop:      Ctrl+C`,
  ];
  const rule = "─".repeat(60);
  console.log(`\n${rule}\n${lines.map((line) => `  ${line}`).join("\n")}\n${rule}`);
}

/** The demo password that server/db/seed.ts wrote next to the database. */
function demo_password(env) {
  const file = path.join(path.dirname(env.DB_FILE), "demo-password.txt");
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    return `(see ${path.relative(root, file)})`;
  }
}
