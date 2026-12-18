import { AwsClient } from "aws4fetch";
import { XMLParser } from "fast-xml-parser";

/**
 * S3-compatible object storage (Cloudflare R2, Supabase Storage, Amazon S3, Google Cloud
 * Storage in interoperability mode). Path-style URLs: <endpoint>/<bucket>/<key>.
 * Configured by S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION.
 * SERVER ONLY.
 */

export type S3Config = { endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string; region: string };

export function s3_config_from_env(env = process.env): S3Config | null {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = env;
  if (!S3_ENDPOINT || !S3_BUCKET) return null;
  if (!S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) throw new Error("S3_ENDPOINT is set but S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY are missing");
  return {
    endpoint: S3_ENDPOINT.replace(/\/+$/, ""),
    bucket: S3_BUCKET,
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
    region: env.S3_REGION || "auto",
  };
}

export class S3Error extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const xml = new XMLParser({ ignoreAttributes: true, parseTagValue: false });

export class S3Store {
  private client: AwsClient;
  private cfg: S3Config;
  constructor(cfg: S3Config) {
    this.cfg = cfg;
    this.client = new AwsClient({
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      service: "s3",
      region: cfg.region,
      retries: 3,
    });
  }

  url(key = "") {
    return `${this.cfg.endpoint}/${this.cfg.bucket}${key ? `/${key}` : ""}`;
  }

  private async call(url: string, init: RequestInit & { okStatuses?: number[] } = {}) {
    const { okStatuses = [], ...rest } = init;
    const res = await this.client.fetch(url, { signal: AbortSignal.timeout(120_000), ...rest });
    if (!res.ok && !okStatuses.includes(res.status)) {
      const text = await res.text().catch(() => "");
      throw new S3Error(res.status, `S3 ${rest.method ?? "GET"} ${url.replace(this.cfg.endpoint, "")} failed: ${res.status} ${text.slice(0, 300)}`);
    }
    return res;
  }

  async put(key: string, body: Uint8Array, contentType: string) {
    await this.call(this.url(key), { method: "PUT", body: body as BodyInit, headers: { "content-type": contentType } });
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.call(this.url(key));
    return Buffer.from(await res.arrayBuffer());
  }

  /** First bytes of an object (file-type checks without downloading it). */
  async head(key: string, bytes: number): Promise<Buffer> {
    const res = await this.call(this.url(key), { headers: { range: `bytes=0-${bytes - 1}` }, okStatuses: [416] });
    return res.status === 416 ? Buffer.alloc(0) : Buffer.from(await res.arrayBuffer());
  }

  /** Size and first bytes of a file in one request (a ranged GET), or null if it is missing. */
  async probe(key: string, bytes: number): Promise<{ size: number; head: Buffer } | null> {
    const res = await this.call(this.url(key), { headers: { range: `bytes=0-${bytes - 1}` }, okStatuses: [404, 416] });
    if (res.status === 404) return null;
    if (res.status === 416) return { size: 0, head: Buffer.alloc(0) };
    const head = Buffer.from(await res.arrayBuffer()).subarray(0, bytes);
    const total = /\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1];
    return { size: Number(total ?? res.headers.get("content-length") ?? head.length), head };
  }

  async info(key: string): Promise<{ size: number } | null> {
    const res = await this.call(this.url(key), { method: "HEAD", okStatuses: [404] });
    if (res.status === 404) return null;
    return { size: Number(res.headers.get("content-length") ?? 0) };
  }

  async delete(key: string) {
    await this.call(this.url(key), { method: "DELETE", okStatuses: [404] });
  }

  async copy(from: string, to: string) {
    await this.call(this.url(to), { method: "PUT", headers: { "x-amz-copy-source": `/${this.cfg.bucket}/${from}` } });
  }

  async list(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const q = new URLSearchParams({ "list-type": "2", prefix, "max-keys": "1000" });
      if (token) q.set("continuation-token", token);
      const res = await this.call(`${this.url()}?${q}`);
      const doc = xml.parse(await res.text())?.ListBucketResult ?? {};
      const contents = doc.Contents ? (Array.isArray(doc.Contents) ? doc.Contents : [doc.Contents]) : [];
      for (const c of contents) if (typeof c.Key === "string") keys.push(c.Key);
      token = doc.IsTruncated === "true" ? doc.NextContinuationToken : undefined;
    } while (token);
    return keys;
  }

  async deletePrefix(prefix: string) {
    const keys = await this.list(prefix.endsWith("/") ? prefix : `${prefix}/`);
    for (let i = 0; i < keys.length; i += 16) await Promise.all(keys.slice(i, i + 16).map((k) => this.delete(k)));
  }

  /** A time-limited URL that lets the holder GET or PUT one object without credentials. */
  async signedUrl(key: string, method: "GET" | "PUT", expires_seconds: number) {
    const url = new URL(this.url(key));
    url.searchParams.set("X-Amz-Expires", String(expires_seconds));
    const signed = await this.client.sign(url.toString(), { method, aws: { signQuery: true } });
    return signed.url;
  }
}
