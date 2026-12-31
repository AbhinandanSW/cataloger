import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { WorkspaceRole } from "@/types/enums";
import { dispatch_internal } from "@/server/api";
import { INTERNAL_API_BASE } from "@/common/api_client";

/** Calls the API router in-process like a browser would, keeping a cookie jar. */
export class TestClient {
  cookie = "";

  async request<T = unknown>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const is_raw = body instanceof Uint8Array;
    // Accepts "/publications/1" or a full URL path as returned by the API.
    const url = path.startsWith(INTERNAL_API_BASE) ? path : `${INTERNAL_API_BASE}${path}`;
    const req = new Request(`http://localhost${url}`, {
      method,
      headers: {
        host: "localhost",
        ...(body !== undefined && !is_raw ? { "content-type": "application/json" } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : is_raw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
    });
    const res = await dispatch_internal(req);
    const set_cookie = res.headers.get("set-cookie");
    if (set_cookie) {
      const pair = set_cookie.split(";")[0];
      this.cookie = pair.endsWith("=") ? "" : pair;
    }
    const is_json = res.headers.get("content-type")?.includes("json");
    const text = is_json ? await res.text() : "";
    if (!is_json) await res.arrayBuffer(); // drain binary bodies (images)
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T, type: res.headers.get("content-type"), headers: res.headers };
  }

  get = <T = unknown>(path: string) => this.request<T>("GET", path);
  post = <T = unknown>(path: string, body?: unknown) => this.request<T>("POST", path, body);
  patch = <T = unknown>(path: string, body?: unknown) => this.request<T>("PATCH", path, body);
  put = <T = unknown>(path: string, body?: unknown) => this.request<T>("PUT", path, body);
  del = <T = unknown>(path: string) => this.request<T>("DELETE", path);

  /** Signs up a fresh user and returns their email. */
  async signup(name = "Test User") {
    const email = `${name.toLowerCase().replace(/\W+/g, ".")}.${crypto.randomUUID().slice(0, 8)}@example.com`;
    const res = await this.post("/auth/signup", { name, email, password: "correct-horse" });
    if (res.status !== 201) throw new Error(`signup failed: ${JSON.stringify(res.body)}`);
    return email;
  }
}

/** Puts an existing account in a workspace, straight in the database: the app has no invitations. */
export async function add_member(ws: string, email: string, role: WorkspaceRole) {
  const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.slug, ws));
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  await db.insert(schema.workspace_members).values({ workspaceId: workspace.id, userId: user.id, role });
}
