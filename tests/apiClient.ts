import { dispatch } from "@/server";
import { API_BASE } from "@/utils/apiClient";

/** Calls the API router in-process like a browser would, keeping a cookie jar. */
export class TestClient {
  cookie = "";

  async request<T = unknown>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const isRaw = body instanceof Uint8Array;
    // Accepts "/publications/1" or a full "/api/v1/..." URL as returned by the API.
    const url = path.startsWith(API_BASE) ? path : `${API_BASE}${path}`;
    const req = new Request(`http://localhost${url}`, {
      method,
      headers: {
        host: "localhost",
        ...(body !== undefined && !isRaw ? { "content-type": "application/json" } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isRaw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
    });
    const res = await dispatch(req);
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";")[0];
      this.cookie = pair.endsWith("=") ? "" : pair;
    }
    const isJson = res.headers.get("content-type")?.includes("json");
    const text = isJson ? await res.text() : "";
    if (!isJson) await res.arrayBuffer(); // drain binary bodies (images)
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T, type: res.headers.get("content-type") };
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
