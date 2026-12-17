import { copyFile as fsCopyFile, mkdir, readFile, writeFile, rm, stat, rename } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import { S3Store, s3ConfigFromEnv } from "./s3.ts";
import { SupabaseStore, supabaseConfigFromEnv } from "./supabase_storage.ts";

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

const s3Config = s3ConfigFromEnv();
const supabaseConfig = s3Config ? null : supabaseConfigFromEnv();
const supabase = supabaseConfig ? new SupabaseStore(supabaseConfig) : null;

/** The object store, or null when files live in the local folder. */
export const remote: S3Store | SupabaseStore | null = s3Config ? new S3Store(s3Config) : supabase;
export const STORAGE_LABEL = s3Config
  ? `s3 ${s3Config.endpoint.replace(/^https?:\/\//, "")}/${s3Config.bucket}`
  : (supabase?.label ?? `local ${STORAGE_DIR}`);

/**
 * Where browsers load public files (page images, media) from: FILES_PUBLIC_URL (e.g. a CDN
 * domain in front of the bucket), else the Supabase bucket's public address. Without either,
 * files go through /api/internal/files/*.
 */
const PUBLIC_BASE = process.env.FILES_PUBLIC_URL?.replace(/\/+$/, "") || supabase?.publicBase || null;

/** Largest file the storage accepts, in MB (Supabase Free: 50), or null for no extra limit. */
export const storageMaxFileMb = (): number | null => {
  const configured = Number(process.env.STORAGE_MAX_FILE_MB);
  if (configured > 0) return configured;
  return supabase ? 50 : null;
};
const isPublicKey = (key: string) => key.startsWith("pages/") || key.startsWith("assets/");

/** URL the browser uses to load a stored file. */
export const fileUrl = (key: string) => (PUBLIC_BASE && isPublicKey(key) ? `${PUBLIC_BASE}/${key}` : `/api/internal/files/${key}`);

/** A short-lived direct URL for reading (remote storage only). */
export const signedGetUrl = (key: string, seconds = 3600) => {
  resolveKey(key);
  if (!remote) throw new Error("signedGetUrl needs remote storage");
  return remote.signedUrl(key, "GET", seconds);
};
/** A direct upload URL the browser can PUT to (remote storage only). */
export const signedPutUrl = (key: string, seconds = 3600) => {
  resolveKey(key);
  if (!remote) throw new Error("signedPutUrl needs remote storage");
  return remote.signedUrl(key, "PUT", seconds);
};

function resolveKey(key: string): string {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..")) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  const full = path.join(/*turbopackIgnore: true*/ STORAGE_DIR, ...key.split("/"));
  if (!full.startsWith(STORAGE_DIR + path.sep)) throw new Error(`Invalid storage key: ${key}`);
  return full;
}

export async function putFile(key: string, data: Buffer | Uint8Array): Promise<void> {
  const full = resolveKey(key);
  if (remote) return remote.put(key, data, mimeFor(key));
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
}

export async function getFile(key: string): Promise<Buffer> {
  const full = resolveKey(key);
  return remote ? remote.get(key) : readFile(full);
}

/** Local storage only; with remote storage, send the browser to signedGetUrl instead. */
export function streamFile(key: string, range?: { start: number; end: number }) {
  if (remote) throw new Error("streamFile is for local storage");
  return createReadStream(resolveKey(key), range);
}

export async function fileInfo(key: string): Promise<{ size: number } | null> {
  if (remote) {
    resolveKey(key);
    return remote.info(key);
  }
  try {
    const s = await stat(resolveKey(key));
    return s.isFile() ? { size: s.size } : null;
  } catch {
    return null;
  }
}

/** Size and first bytes of a file (one request on remote storage), or null if it is missing. */
export async function fileProbe(key: string, bytes = 8): Promise<{ size: number; head: Buffer } | null> {
  resolveKey(key);
  if (remote) return remote.probe(key, bytes);
  const info = await fileInfo(key);
  return info ? { size: info.size, head: await fileHead(key, bytes) } : null;
}

/** First bytes of a file, for file-type checks. */
export async function fileHead(key: string, bytes = 8): Promise<Buffer> {
  const full = resolveKey(key);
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

export async function deleteFile(key: string): Promise<void> {
  const full = resolveKey(key);
  if (remote) return remote.delete(key);
  await rm(full, { force: true });
}

/** Deletes everything under a prefix, e.g. `pages/<publicationId>`. */
export async function deletePrefix(prefix: string): Promise<void> {
  const full = resolveKey(prefix);
  if (remote) return remote.deletePrefix(prefix);
  await rm(full, { recursive: true, force: true });
}

/**
 * Streams a web ReadableStream (e.g. a request body) to storage without buffering it in memory.
 * Throws `FileTooLargeError` (and removes the partial file) once `maxBytes` is exceeded.
 * Returns bytes written and the first 8 bytes (for file-type sniffing).
 */
export class FileTooLargeError extends Error {}

export async function putStream(
  key: string,
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<{ size: number; head: Buffer }> {
  const full = resolveKey(key);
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
      if (size > maxBytes) {
        await reader.cancel();
        throw new FileTooLargeError(`File is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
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

export async function moveFile(fromKey: string, toKey: string): Promise<void> {
  const to = resolveKey(toKey);
  if (remote) {
    resolveKey(fromKey);
    if ("move" in remote) return remote.move(fromKey, toKey); // Supabase: a rename, no copy
    await remote.copy(fromKey, toKey);
    return remote.delete(fromKey);
  }
  await mkdir(path.dirname(to), { recursive: true });
  await rename(resolveKey(fromKey), to);
}

export async function copyFile(fromKey: string, toKey: string): Promise<void> {
  const to = resolveKey(toKey);
  if (remote) {
    resolveKey(fromKey);
    return remote.copy(fromKey, toKey);
  }
  await mkdir(path.dirname(to), { recursive: true });
  await fsCopyFile(resolveKey(fromKey), to);
}

export async function putJson(key: string, value: unknown) {
  await putFile(key, Buffer.from(JSON.stringify(value)));
}

export async function getJson<T>(key: string): Promise<T | null> {
  try {
    return JSON.parse((await getFile(key)).toString("utf8")) as T;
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
export const mimeFor = (key: string) => MIME[path.extname(key).toLowerCase()] ?? "application/octet-stream";
