import { copyFile as fsCopyFile, mkdir, readFile, readdir, writeFile, rm, stat, rename, utimes } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { S3Store, s3_config_from_env } from "./s3.ts";
import { SupabaseStore, supabase_config_from_env } from "./supabase_storage.ts";

/**
 * File storage behind one set of functions, the first that is configured:
 *  - S3_ENDPOINT + S3_BUCKET: S3-compatible object storage (Cloudflare R2, Amazon S3, …).
 *  - NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY: Supabase Storage (bucket created for you).
 *  - Otherwise: a local folder (local/storage), for development and tests.
 * SERVER ONLY — do not import from client components.
 *
 * Keys are forward-slash paths such as:
 *   uploads/<uuid>.pdf
 *   pages/<publicationId>/<pageNumber>-md.webp
 *   assets/<workspaceId>/<uuid>.jpg
 */

// turbopackIgnore: local files are read at run time, never part of the deployed bundle.
export const STORAGE_DIR = process.env.STORAGE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "local", "storage");

const s3_config = s3_config_from_env();
const supabase_config = s3_config ? null : supabase_config_from_env();
const supabase = supabase_config ? new SupabaseStore(supabase_config) : null;

/** The object store, or null when files live in the local folder. */
export const remote: S3Store | SupabaseStore | null = s3_config ? new S3Store(s3_config) : supabase;
export const STORAGE_LABEL = s3_config
  ? `s3 ${s3_config.endpoint.replace(/^https?:\/\//, "")}/${s3_config.bucket}`
  : (supabase?.label ?? `local ${STORAGE_DIR}`);

/**
 * Where browsers load public files (page images, media) from: FILES_PUBLIC_URL (e.g. a CDN
 * domain in front of the bucket), else the Supabase bucket's public address. Without either,
 * files go through /api/internal/files/*.
 */
const PUBLIC_BASE = process.env.FILES_PUBLIC_URL?.replace(/\/+$/, "") || supabase?.publicBase || null;

/** Largest file the storage accepts, in MB (Supabase Free: 50), or null for no extra limit. */
export const storage_max_file_mb = (): number | null => {
  const configured = Number(process.env.STORAGE_MAX_FILE_MB);
  if (configured > 0) return configured;
  return supabase ? 50 : null;
};
const is_public_key = (key: string) => key.startsWith("pages/") || key.startsWith("assets/");

/** URL the browser uses to load a stored file. */
export const file_url = (key: string) => (PUBLIC_BASE && is_public_key(key) ? `${PUBLIC_BASE}/${key}` : `/api/internal/files/${key}`);

/** A short-lived direct URL for reading (remote storage only). */
export const signed_get_url = (key: string, seconds = 3600) => {
  resolve_key(key);
  if (!remote) throw new Error("signedGetUrl needs remote storage");
  return remote.signedUrl(key, "GET", seconds);
};
/** A direct upload URL the browser can PUT to (remote storage only). */
export const signed_put_url = (key: string, seconds = 3600) => {
  resolve_key(key);
  if (!remote) throw new Error("signedPutUrl needs remote storage");
  return remote.signedUrl(key, "PUT", seconds);
};

/** The file behind a key in local storage (for code that needs a real path or random access). */
export function local_path(key: string): string {
  if (remote) throw new Error("local_path is for local storage");
  return resolve_key(key);
}

function resolve_key(key: string): string {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..")) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  const full = path.join(/*turbopackIgnore: true*/ STORAGE_DIR, ...key.split("/"));
  if (!full.startsWith(STORAGE_DIR + path.sep)) throw new Error(`Invalid storage key: ${key}`);
  return full;
}

export async function put_file(key: string, data: Buffer | Uint8Array): Promise<void> {
  const full = resolve_key(key);
  if (remote) return remote.put(key, data, mime_for(key));
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
}

export async function get_file(key: string): Promise<Buffer> {
  const full = resolve_key(key);
  return remote ? remote.get(key) : readFile(full);
}

/** Local storage only; with remote storage, send the browser to signedGetUrl instead. */
export function stream_file(key: string, range?: { start: number; end: number }) {
  if (remote) throw new Error("streamFile is for local storage");
  return createReadStream(resolve_key(key), range);
}

export async function file_info(key: string): Promise<{ size: number } | null> {
  if (remote) {
    resolve_key(key);
    return remote.info(key);
  }
  try {
    const s = await stat(resolve_key(key));
    return s.isFile() ? { size: s.size } : null;
  } catch {
    return null;
  }
}

/** Size and first bytes of a file (one request on remote storage), or null if it is missing. */
export async function file_probe(key: string, bytes = 8): Promise<{ size: number; head: Buffer } | null> {
  resolve_key(key);
  if (remote) return remote.probe(key, bytes);
  const info = await file_info(key);
  return info ? { size: info.size, head: await file_head(key, bytes) } : null;
}

/** First bytes of a file, for file-type checks. */
export async function file_head(key: string, bytes = 8): Promise<Buffer> {
  const full = resolve_key(key);
  if (remote) return remote.head(key, bytes);
  const fh = await import("node:fs/promises").then((m) => m.open(full, "r"));
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

export async function delete_file(key: string): Promise<void> {
  const full = resolve_key(key);
  if (remote) return remote.delete(key);
  await rm(full, { force: true });
}

/** Deletes everything under a prefix, e.g. `pages/<publicationId>`. */
export async function delete_prefix(prefix: string): Promise<void> {
  const full = resolve_key(prefix);
  if (remote) return remote.deletePrefix(prefix);
  await rm(full, { recursive: true, force: true });
}

/**
 * Streams a web ReadableStream (e.g. a request body) to storage without buffering it in memory.
 * Throws `FileTooLargeError` (and removes the partial file) once `maxBytes` is exceeded.
 * Returns bytes written and the first 8 bytes (for file-type sniffing).
 */
export class FileTooLargeError extends Error {}

export async function put_stream(
  key: string,
  body: ReadableStream<Uint8Array>,
  max_bytes: number,
): Promise<{ size: number; head: Buffer }> {
  const full = resolve_key(key);
  if (remote) throw new Error("putStream is for local storage; remote uploads go straight to the bucket");
  await mkdir(path.dirname(full), { recursive: true });
  const out = createWriteStream(full);
  let size = 0;
  let head = Buffer.alloc(0);
  try {
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max_bytes) {
        await reader.cancel();
        throw new FileTooLargeError(`File is larger than ${Math.round(max_bytes / 1024 / 1024)} MB`);
      }
      if (head.length < 8) head = Buffer.concat([head, Buffer.from(value.subarray(0, 8 - head.length))]);
      if (!out.write(value)) await new Promise<void>((r) => out.once("drain", () => r()));
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
    return { size, head };
  } catch (err) {
    out.destroy();
    await rm(full, { force: true });
    throw err;
  }
}

export async function move_file(from_key: string, to_key: string): Promise<void> {
  const to = resolve_key(to_key);
  if (remote) {
    resolve_key(from_key);
    if ("move" in remote) return remote.move(from_key, to_key); // Supabase: a rename, no copy
    await remote.copy(from_key, to_key);
    return remote.delete(from_key);
  }
  await mkdir(path.dirname(to), { recursive: true });
  await rename(resolve_key(from_key), to);
}

export async function copy_file(from_key: string, to_key: string): Promise<void> {
  const to = resolve_key(to_key);
  if (remote) {
    resolve_key(from_key);
    return remote.copy(from_key, to_key);
  }
  await mkdir(path.dirname(to), { recursive: true });
  await fsCopyFile(resolve_key(from_key), to);
}

export async function put_json(key: string, value: unknown) {
  await put_file(key, Buffer.from(JSON.stringify(value)));
}

export async function get_json<T>(key: string): Promise<T | null> {
  try {
    return JSON.parse((await get_file(key)).toString("utf8")) as T;
  } catch {
    return null;
  }
}

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".mp4": "video/mp4",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
};
export const mime_for = (key: string) => MIME[path.extname(key).toLowerCase()] ?? "application/octet-stream";

// ---- a file on this computer's disk, for tools that read by path ---------------

const CACHE_DIR = path.join(/*turbopackIgnore: true*/ tmpdir(), "flipbook-files");
const CACHE_MAX_AGE_MS = 6 * 60 * 60_000;
const downloading = new Map<string, Promise<string>>();

/**
 * A path on this computer where the stored file can be read, without loading it into memory:
 * the file itself with local storage; otherwise a copy streamed to a temp folder once and
 * shared by every job in this process that needs it (e.g. all chunks of one PDF). Copies
 * nobody touched for 6 hours are removed on the next download; drop_local_copy removes one.
 */
export async function local_copy(key: string): Promise<string> {
  const full = resolve_key(key);
  if (!remote) return full;
  const cached = path.join(CACHE_DIR, key.replaceAll("/", "__"));
  const running = downloading.get(key);
  if (running) return running;
  if (await exists(cached)) {
    await utimes(cached, new Date(), new Date()).catch(() => undefined);
    return cached;
  }
  const download = (async () => {
    await mkdir(CACHE_DIR, { recursive: true });
    await sweep_cache();
    const res = await fetch(await signed_get_url(key, 600));
    if (!res.ok || !res.body) throw new Error(`Could not download ${key} (${res.status})`);
    const partial = `${cached}.${process.pid}.part`;
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(partial));
    await rename(partial, cached);
    return cached;
  })().finally(() => downloading.delete(key));
  downloading.set(key, download);
  return download;
}

/** Removes this process's downloaded copy of `key` (nothing to do with local storage). */
export async function drop_local_copy(key: string): Promise<void> {
  if (!remote) return;
  await rm(path.join(CACHE_DIR, key.replaceAll("/", "__")), { force: true });
}

async function exists(file: string) {
  return stat(file).then(
    (s) => s.isFile(),
    () => false,
  );
}

async function sweep_cache() {
  const now = Date.now();
  for (const name of await readdir(CACHE_DIR).catch(() => [] as string[])) {
    const file = path.join(CACHE_DIR, name);
    const s = await stat(file).catch(() => null);
    if (s && now - s.mtimeMs > CACHE_MAX_AGE_MS) await rm(file, { force: true });
  }
}
