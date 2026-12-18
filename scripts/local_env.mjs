/**
 * Shared by `npm run dev:local` and `npm run start:local`: the environment that keeps everything
 * on this computer, whatever .env says. Next.js never overrides variables that are already set,
 * so the empty values below win over .env.
 *  - embedded Postgres in local/db and files in local/storage (never Supabase, R2 or S3)
 *  - the worker inside the Next.js server, WORKER_CONCURRENCY jobs at once (default 3)
 *  - no email service: emails are printed in the console and saved to local/storage/outbox
 *  - no plan limits (PLAN_LIMITS=off) and no email codes at checkout
 */
import { spawn } from "node:child_process";
import path from "node:path";

export const root = process.cwd();

export function local_port() {
  const args = process.argv.slice(2);
  return Number(args[args.indexOf("--port") + 1]) || 3000;
}

export function local_env(port) {
  return {
    ...process.env,
    DATABASE_URL: "",
    PGLITE_DIR: path.join(root, "local", "db"),
    STORAGE_DIR: path.join(root, "local", "storage"),
    S3_ENDPOINT: "",
    S3_BUCKET: "",
    SUPABASE_URL: "",
    NEXT_PUBLIC_SUPABASE_URL: "",
    SUPABASE_SECRET_KEY: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    WORKER_WAKE_URL: "",
    FILES_PUBLIC_URL: "",
    STORAGE_MAX_FILE_MB: "",
    SMTP_HOST: "",
    RESEND_API_KEY: "",
    APP_URL: `http://localhost:${port}`,
    PLAN_LIMITS: "off",
    NEXT_PUBLIC_CHECKOUT_EMAIL_CODES: "off",
    PLATFORM_ADMIN_EMAILS: process.env.PLATFORM_ADMIN_EMAILS || "demo@flipbook.local",
    WORKER_CONCURRENCY: process.env.WORKER_CONCURRENCY || "3",
    UV_THREADPOOL_SIZE: process.env.UV_THREADPOOL_SIZE || "8", // sharp encodes page images on this pool
    NEXT_TELEMETRY_DISABLED: "1",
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

export function banner(title, port, env) {
  console.log(`
────────────────────────────────────────────────────────────
  ${title}
  Open:      http://localhost:${port}
  Sign in:   demo@flipbook.local / demo-password-123
  Worker:    inside the app, ${env.WORKER_CONCURRENCY} job(s) at a time
  Data:      local/db, local/storage (emails: local/storage/outbox)
────────────────────────────────────────────────────────────`);
}
