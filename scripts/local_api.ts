/**
 * Small client for the local scripts (jobs status, load test): calls the running app's
 * internal API with a session cookie, the same way the browser does.
 * The app must be running (`npm run dev:local`); the embedded database belongs to it.
 */
import { createReadStream, readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { INTERNAL_API_BASE } from "@/common/api_client";

/** The demo account; its password is the one server/db/seed.ts wrote to local/demo-password.txt. */
export const DEMO_LOGIN = {
  email: "demo@flipbook.local",
  get password() {
    return process.env.DEMO_PASSWORD || readFileSync("local/demo-password.txt", "utf8").trim();
  },
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
    path: string,
  ) {
    super(`${status} on ${path}: ${typeof body === "object" && body && "message" in body ? String(body.message) : JSON.stringify(body)}`);
  }
}

export class LocalApi {
  private cookie = "";

  constructor(readonly base_url: string) {}

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.base_url}${INTERNAL_API_BASE}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set_cookie = res.headers.get("set-cookie");
    if (set_cookie) this.cookie = set_cookie.split(";")[0];
    const text = await res.text();
    const data = text ? safe_json(text) : null;
    if (!res.ok) throw new ApiError(res.status, data, path);
    return data as T;
  }

  get = <T>(path: string) => this.request<T>("GET", path);
  post = <T>(path: string, body: unknown) => this.request<T>("POST", path, body);

  async log_in(email: string, password: string) {
    const res = await this.post<{ twoStepRequired?: boolean }>("/auth/login", { email, password });
    if (res.twoStepRequired) throw new Error(`${email} has two-step sign-in on; the scripts cannot sign in as this user.`);
  }

  /** Signs up, or signs in when the account already exists (scripts reuse their users). */
  async sign_up_or_log_in(email: string, password: string, name: string) {
    try {
      await this.post("/auth/signup", { email, name, password });
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 409)) throw err;
      await this.log_in(email, password);
    }
  }

  /** Streams a file through presign + PUT, as the browser does. Returns the upload key. */
  /** Large files go up in parts, four at a time, like the browser does; small ones in one PUT. */
  async upload_file(file: string, content_type: string): Promise<string> {
    const { size } = await stat(file);
    const name = file.split(/[\\/]/).pop()!;
    if (size >= 32 * 1024 * 1024) {
      const res = await fetch(`${this.base_url}${INTERNAL_API_BASE}/uploads/multipart`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: this.cookie },
        body: JSON.stringify({ fileName: name, contentType: content_type, size }),
      });
      if (res.ok) return this.send_parts(file, size, (await res.json()) as { uploadKey: string; partSize: number; partCount: number });
      const body = safe_json(await res.text()) as { error?: { code?: string } };
      if (body?.error?.code !== "multipart_unavailable") throw new ApiError(res.status, body, "multipart");
    }
    const pre = await this.post<{ uploadKey: string; uploadUrl: string }>("/uploads/presign", { fileName: name, contentType: content_type, size });
    const url = pre.uploadUrl.startsWith("http") ? pre.uploadUrl : `${this.base_url}${pre.uploadUrl}`;
    const res = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": content_type, "Content-Length": String(size), ...(url.startsWith(this.base_url) ? { Cookie: this.cookie } : {}) },
      body: Readable.toWeb(createReadStream(file)) as ReadableStream,
      duplex: "half",
    } as RequestInit);
    if (!res.ok) throw new ApiError(res.status, safe_json(await res.text()), "upload");
    return pre.uploadKey;
  }

  private async send_parts(file: string, size: number, plan: { uploadKey: string; partSize: number; partCount: number }) {
    const base = `${this.base_url}${INTERNAL_API_BASE}/uploads/${plan.uploadKey}`;
    const todo = Array.from({ length: plan.partCount }, (_, i) => i + 1);
    const send = async () => {
      for (let n = todo.shift(); n !== undefined; n = todo.shift()) {
        const start = (n - 1) * plan.partSize;
        const end = Math.min(size, start + plan.partSize);
        const res = await fetch(`${base}/parts/${n}`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream", "Content-Length": String(end - start), Cookie: this.cookie },
          body: Readable.toWeb(createReadStream(file, { start, end: end - 1 })) as ReadableStream,
          duplex: "half",
        } as RequestInit);
        if (!res.ok) throw new ApiError(res.status, safe_json(await res.text()), `part ${n}`);
      }
    };
    await Promise.all(Array.from({ length: 4 }, send));
    const done = await fetch(`${base}/complete`, { method: "POST", headers: { Cookie: this.cookie } });
    if (!done.ok) throw new ApiError(done.status, safe_json(await done.text()), "complete");
    return plan.uploadKey;
  }
}

function safe_json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 300);
  }
}

/** --name value from the command line. */
export function cli_arg(name: string): string | undefined {
  const args = process.argv.slice(2);
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

export const app_url = () => cli_arg("url") ?? process.env.APP_URL ?? "http://localhost:3000";
