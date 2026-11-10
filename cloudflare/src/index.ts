import { Container, getContainer } from "@cloudflare/containers";
import type { DurableObject } from "cloudflare:workers";

/**
 * Wakes the worker container (Dockerfile.worker, workers/server.ts).
 *   POST /run    from the website after it queues a job (Bearer WORKER_SECRET)
 *   cron         POST /tick: due feed syncs, scheduled publishing, leftover jobs
 *   GET  /health container status
 * One container instance; the Postgres job queue makes extra wake-ups harmless.
 */

type Env = {
  WORKER: DurableObjectNamespace<FlipbookWorker>;
  WORKER_SECRET: string;
  DATABASE_URL: string;
  S3_ENDPOINT: string;
  S3_BUCKET: string;
  S3_ACCESS_KEY_ID: string;
  S3_SECRET_ACCESS_KEY: string;
  S3_REGION?: string;
  FILES_PUBLIC_URL?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  APP_URL?: string;
  PDF_WORKERS?: string;
};

const PASS_THROUGH = [
  "WORKER_SECRET",
  "DATABASE_URL",
  "S3_ENDPOINT",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_REGION",
  "FILES_PUBLIC_URL",
  "RESEND_API_KEY",
  "MAIL_FROM",
  "APP_URL",
  "PDF_WORKERS",
] as const;

export class FlipbookWorker extends Container<Env> {
  defaultPort = 8080;
  // Sleep after a minute without requests, unless a job is still running (below).
  sleepAfter = "1m";

  constructor(ctx: DurableObject["ctx"], env: Env) {
    super(ctx, env);
    const vars: Record<string, string> = { PDF_WORKERS: "2" };
    for (const k of PASS_THROUGH) if (env[k]) vars[k] = env[k] as string;
    this.envVars = vars;
  }

  /** Do not put the container to sleep in the middle of a PDF conversion. */
  override async onActivityExpired() {
    try {
      const res = await this.containerFetch("http://worker/health");
      const status = (await res.json()) as { busy?: boolean };
      if (status.busy) {
        this.renewActivityTimeout();
        return;
      }
    } catch {
      // not answering: stop it; the queue requeues an unfinished job on the next tick
    }
    await this.stop();
  }
}

const container = (env: Env) => getContainer(env.WORKER, "main");
const call = (env: Env, path: "/run" | "/tick") =>
  container(env).fetch(new Request(`http://worker${path}`, { method: "POST", headers: { authorization: `Bearer ${env.WORKER_SECRET}` } }));

function authorized(req: Request, env: Env) {
  const given = req.headers.get("authorization") ?? "";
  const want = `Bearer ${env.WORKER_SECRET}`;
  if (!env.WORKER_SECRET || given.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= given.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (req.method === "POST" && (pathname === "/run" || pathname === "/tick")) {
      if (!authorized(req, env)) return Response.json({ error: "unauthorized" }, { status: 401 });
      // Answer the website at once; starting the container can take a few seconds.
      ctx.waitUntil(call(env, pathname).then((r) => void r.body?.cancel()));
      return Response.json({ ok: true }, { status: 202 });
    }
    if (req.method === "GET" && pathname === "/health") {
      if (!authorized(req, env)) return Response.json({ error: "unauthorized" }, { status: 401 });
      return container(env).fetch(new Request("http://worker/health"));
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(call(env, "/tick").then((r) => void r.body?.cancel()));
  },
} satisfies ExportedHandler<Env>;
