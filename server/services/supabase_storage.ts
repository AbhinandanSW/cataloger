/**
 * Supabase Storage through its own API: needs only the project URL and the secret key
 * (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY). Creates the bucket (public) on first use.
 * Same methods as S3Store, so server/services/storage.ts can use either. SERVER ONLY.
 * Loaded by Node directly in PDF worker threads: no parameter properties, relative imports only.
 */

export type SupabaseStorageConfig = { url: string; secretKey: string; bucket: string };

export function supabase_config_from_env(env = process.env): SupabaseStorageConfig | null {
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const secret_key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret_key) return null;
  return { url: url.replace(/\/+$/, ""), secretKey: secret_key, bucket: env.SUPABASE_BUCKET || "flipbook-files" };
}

/** Page images and media never change for a given key, so browsers and the CDN may keep them. */
const cache_control_for = (key: string) => (key.startsWith("pages/") || key.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache");

export class SupabaseStore {
  private cfg: SupabaseStorageConfig;
  private api: string;
  private bucketReady: Promise<void> | null = null;

  constructor(cfg: SupabaseStorageConfig) {
    this.cfg = cfg;
    this.api = `${cfg.url}/storage/v1`;
  }

  /** Public address of the bucket's files (no key needed to read them). */
  get publicBase() {
    return `${this.api}/object/public/${this.cfg.bucket}`;
  }

  get label() {
    return `supabase ${this.cfg.url.replace(/^https?:\/\//, "")}/${this.cfg.bucket}`;
  }

  private headers(extra: Record<string, string> = {}) {
    return { authorization: `Bearer ${this.cfg.secretKey}`, apikey: this.cfg.secretKey, ...extra };
  }

  private async call(path: string, init: RequestInit & { okStatuses?: number[] } = {}) {
    await this.ensureBucket();
    return this.raw(path, init);
  }

  private async raw(path: string, init: RequestInit & { okStatuses?: number[] } = {}) {
    const { okStatuses = [], ...rest } = init;
    // Large files can take a while; anything slower than two minutes is treated as a failure.
    const res = await fetch(`${this.api}${path}`, { signal: AbortSignal.timeout(120_000), ...rest, headers: this.headers(rest.headers as Record<string, string>) });
    if (!res.ok && !okStatuses.includes(res.status)) {
      const text = await res.text().catch(() => "");
      throw new Error(`Supabase Storage ${rest.method ?? "GET"} ${path.split("?")[0]} failed: ${res.status} ${text.slice(0, 300)}`);
    }
    return res;
  }

  /** Creates the public bucket the first time (Storage answers 400 or 404 for a missing one). */
  private ensureBucket() {
    this.bucketReady ??= (async () => {
      const found = await this.raw(`/bucket/${this.cfg.bucket}`, { okStatuses: [400, 404] });
      if (found.ok) return;
      const made = await this.raw("/bucket", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: this.cfg.bucket, name: this.cfg.bucket, public: true }),
        okStatuses: [400, 409], // created meanwhile by another process
      });
      if (!made.ok && !/already exists|duplicate/i.test(await made.text())) {
        throw new Error(`Could not create the Supabase Storage bucket "${this.cfg.bucket}"`);
      }
    })().catch((err) => {
      this.bucketReady = null; // try again next time
      throw err;
    });
    return this.bucketReady;
  }

  private objectPath(key: string) {
    return `/object/${this.cfg.bucket}/${key}`;
  }

  async put(key: string, body: Uint8Array, contentType: string) {
    await this.call(this.objectPath(key), {
      method: "POST",
      body: body as BodyInit,
      headers: { "content-type": contentType, "x-upsert": "true", "cache-control": cache_control_for(key) },
    });
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.call(this.objectPath(key));
    return Buffer.from(await res.arrayBuffer());
  }

  /** First bytes of a file (file-type checks without downloading it). */
  async head(key: string, bytes: number): Promise<Buffer> {
    const res = await this.call(this.objectPath(key), { headers: { range: `bytes=0-${bytes - 1}` }, okStatuses: [416] });
    if (res.status === 416) return Buffer.alloc(0);
    return Buffer.from(await res.arrayBuffer()).subarray(0, bytes);
  }

  /** Size and first bytes of a file in one request (a ranged GET), or null if it is missing. */
  async probe(key: string, bytes: number): Promise<{ size: number; head: Buffer } | null> {
    const res = await this.call(this.objectPath(key), { headers: { range: `bytes=0-${bytes - 1}` }, okStatuses: [400, 404, 416] });
    if (res.status === 400 || res.status === 404) return null;
    if (res.status === 416) return { size: 0, head: Buffer.alloc(0) };
    const head = Buffer.from(await res.arrayBuffer()).subarray(0, bytes);
    const total = /\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1];
    return { size: Number(total ?? head.length), head };
  }

  /** Renames a file inside the bucket: no copy of the bytes. */
  async move(from: string, to: string) {
    await this.call("/object/move", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bucketId: this.cfg.bucket, sourceKey: from, destinationKey: to }),
    });
  }

  async info(key: string): Promise<{ size: number } | null> {
    // A one-byte range answers with the total size in Content-Range, without the download.
    const res = await this.call(this.objectPath(key), { headers: { range: "bytes=0-0" }, okStatuses: [400, 404, 416] });
    if (res.status === 400 || res.status === 404) return null;
    await res.body?.cancel();
    if (res.status === 416) return { size: 0 };
    const total = /\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1];
    return { size: Number(total ?? res.headers.get("content-length") ?? 0) };
  }

  async delete(key: string) {
    await this.deleteMany([key]);
  }

  private async deleteMany(keys: string[]) {
    for (let i = 0; i < keys.length; i += 1000) {
      await this.call(`/object/${this.cfg.bucket}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prefixes: keys.slice(i, i + 1000) }),
      });
    }
  }

  async copy(from: string, to: string) {
    await this.call("/object/copy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bucketId: this.cfg.bucket, sourceKey: from, destinationKey: to }),
    });
  }

  /** Every file under a folder, including subfolders. */
  async list(prefix: string): Promise<string[]> {
    const folder = prefix.replace(/\/+$/, "");
    const keys: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const res = await this.call(`/object/list/${this.cfg.bucket}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prefix: folder, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
      });
      const items = (await res.json()) as { name: string; id: string | null }[];
      for (const item of items) {
        const key = `${folder}/${item.name}`;
        if (item.id) keys.push(key);
        else keys.push(...(await this.list(key))); // a folder
      }
      if (items.length < 1000) break;
    }
    return keys;
  }

  async deletePrefix(prefix: string) {
    const keys = await this.list(prefix);
    if (keys.length) await this.deleteMany(keys);
  }

  /** A time-limited link to read (GET) or upload (PUT) one file without the secret key. */
  async signedUrl(key: string, method: "GET" | "PUT", expires_seconds: number) {
    if (method === "PUT") {
      // Upload links last two hours (Supabase's fixed lifetime); expiresSeconds does not apply.
      const res = await this.call(`/object/upload/sign/${this.cfg.bucket}/${key}`, { method: "POST", headers: { "x-upsert": "true" } });
      const { url } = (await res.json()) as { url: string };
      return `${this.api}${url}`;
    }
    const res = await this.call(`/object/sign/${this.cfg.bucket}/${key}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ expiresIn: expires_seconds }),
    });
    const { signedURL } = (await res.json()) as { signedURL: string };
    return `${this.api}${signedURL}`;
  }
}
