import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { local_path, put_json, put_stream, remote, FileTooLargeError } from "./storage";
import { type UploadMeta, upload_data_key, upload_meta_key } from "./uploads";
import { HttpError, bad_request } from "@/server/http/responses";
import type { MultipartUploadResponse } from "@/types/api";

/**
 * Large uploads in parts (local storage). The browser sends parts of PART_SIZE bytes, several at
 * a time, retries a part that fails and, after a reload, asks which parts arrived and sends only
 * the rest. Parts are files under uploads/<key>.parts/; complete joins them into the usual
 * uploads/<key>.bin, so everything after that is the same as a single-request upload.
 * Uploads nobody finished or used are removed after a day (sweep_old_uploads).
 */

const MB = 1024 * 1024;

/** UPLOAD_PART_MB (default 16, at least 5). */
export function part_size(): number {
  const mb = Math.floor(Number(process.env.UPLOAD_PART_MB));
  return (Number.isFinite(mb) && mb >= 5 ? mb : 16) * MB;
}

export type MultipartMeta = UploadMeta & { multipart?: { partSize: number; partCount: number } };

const parts_dir_key = (key: string) => `uploads/${key}.parts`;
const part_key = (key: string, n: number) => `${parts_dir_key(key)}/${n}`;

export function require_local_storage() {
  if (remote) throw new HttpError(501, "multipart_unavailable", "Uploads in parts work with local storage only; use /uploads/presign.");
}

export function multipart_of(meta: MultipartMeta | null) {
  if (!meta?.multipart) throw new HttpError(404, "not_found", "Upload not found");
  if (meta.completedAt) throw new HttpError(409, "conflict", "This upload is already complete");
  return meta.multipart;
}

export function new_multipart_meta(meta: UploadMeta): MultipartMeta {
  const size = part_size();
  return { ...meta, multipart: { partSize: size, partCount: Math.max(1, Math.ceil(meta.declaredSize / size)) } };
}

/** The size part n must have: full parts, and the remainder last. */
export function expected_part_size(meta: MultipartMeta, n: number): number {
  const { partSize, partCount } = meta.multipart!;
  return n < partCount ? partSize : meta.declaredSize - partSize * (partCount - 1);
}

/** Parts that arrived whole (a part cut off by a restart has the wrong size and is sent again). */
export async function done_parts(key: string, meta: MultipartMeta): Promise<number[]> {
  const dir = local_path(parts_dir_key(key));
  const names = await readdir(dir).catch(() => [] as string[]);
  const done: number[] = [];
  for (const name of names) {
    const n = Number(name);
    if (!Number.isInteger(n) || n < 1 || n > meta.multipart!.partCount) continue;
    const info = await stat(path.join(dir, name)).catch(() => null);
    if (info?.size === expected_part_size(meta, n)) done.push(n);
  }
  return done.sort((a, b) => a - b);
}

export async function multipart_response(key: string, meta: MultipartMeta, max_bytes: number): Promise<MultipartUploadResponse> {
  const { partSize, partCount } = meta.multipart!;
  return { uploadKey: key, partSize, partCount, maxBytes: max_bytes, doneParts: await done_parts(key, meta) };
}

/** Stores one part; it must have exactly the expected size. */
export async function receive_part(key: string, meta: MultipartMeta, n: number, body: ReadableStream<Uint8Array>) {
  const { partCount } = meta.multipart!;
  if (!Number.isInteger(n) || n < 1 || n > partCount) throw bad_request(`Part numbers run from 1 to ${partCount}`);
  const expected = expected_part_size(meta, n);
  let size: number;
  try {
    ({ size } = await put_stream(part_key(key, n), body, expected));
  } catch (err) {
    if (err instanceof FileTooLargeError) throw bad_request(`Part ${n} must be ${expected} bytes`);
    throw err;
  }
  if (size !== expected) {
    await rm(local_path(part_key(key, n)), { force: true });
    throw bad_request(`Part ${n} must be ${expected} bytes, got ${size}`);
  }
}

/** Joins the parts into the upload's file and marks it complete. */
export async function complete_multipart(key: string, meta: MultipartMeta): Promise<{ size: number }> {
  const { partCount } = meta.multipart!;
  const done = await done_parts(key, meta);
  if (done.length !== partCount) {
    const missing = Array.from({ length: partCount }, (_, i) => i + 1).filter((n) => !done.includes(n));
    throw new HttpError(409, "parts_missing", `${missing.length} part(s) have not arrived yet`, { missing: missing.slice(0, 50) });
  }
  const target = local_path(upload_data_key(key));
  const joining = `${target}.joining`;
  await mkdir(path.dirname(target), { recursive: true });
  const out = createWriteStream(joining);
  try {
    for (let n = 1; n <= partCount; n++) {
      await pipeline(createReadStream(local_path(part_key(key, n))), out, { end: n === partCount });
    }
  } catch (err) {
    out.destroy();
    await rm(joining, { force: true });
    throw err;
  }
  await rename(joining, target);
  await rm(local_path(parts_dir_key(key)), { recursive: true, force: true });

  const head = await read_head(target, 5);
  if (meta.contentType === "application/pdf" && !head.equals(Buffer.from("%PDF-"))) {
    await rm(target, { force: true });
    await rm(local_path(upload_meta_key(key)), { force: true });
    throw bad_request("This file is not a PDF");
  }
  await put_json(upload_meta_key(key), { ...meta, size: meta.declaredSize, completedAt: new Date().toISOString() });
  return { size: meta.declaredSize };
}

/** Drops an unfinished upload: its parts and its note. */
export async function abort_multipart(key: string) {
  await rm(local_path(parts_dir_key(key)), { recursive: true, force: true });
  await rm(local_path(upload_meta_key(key)), { force: true });
}

async function read_head(file: string, bytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of createReadStream(file, { start: 0, end: bytes - 1 })) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/**
 * Removes uploads that nobody finished, or finished but never used, after a day (local storage;
 * run by the worker's schedule). With a bucket, set a lifecycle rule on uploads/ instead.
 */
export async function sweep_old_uploads(max_age_ms = 24 * 3600_000): Promise<number> {
  if (remote) return 0;
  const dir = local_path("uploads");
  const removed = new Set<string>();
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const file = path.join(dir, name);
    const info = await stat(file).catch(() => null);
    if (!info || (max_age_ms > 0 && Date.now() - info.mtimeMs < max_age_ms)) continue;
    // A note is older than its parts while a slow upload is still running: they go together.
    const key = name.split(".")[0];
    const parts = name.endsWith(".json") ? await stat(path.join(dir, `${key}.parts`)).catch(() => null) : null;
    if (parts && max_age_ms > 0 && Date.now() - parts.mtimeMs < max_age_ms) continue;
    await rm(file, { recursive: true, force: true });
    removed.add(key);
  }
  return removed.size;
}
