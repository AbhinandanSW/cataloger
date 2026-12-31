import { rate_limit } from "@/server/http/rate_limit";
import { delete_file, file_probe, get_json, move_file, remote, storage_max_file_mb } from "@/server/services/storage";
import { max_upload_bytes, type UploadContentType } from "@/types/enums";
import { format_bytes } from "@/common/format";
import { HttpError, bad_request } from "@/server/http/responses";

/**
 * Direct file uploads.
 *   1. POST /uploads/presign  -> { uploadKey, uploadUrl }
 *   2. PUT  uploadUrl  (raw file bytes as the body)
 *   3. Pass uploadKey to e.g. POST /workspaces/:ws/publications
 * Files land in uploads/<key>.bin with a <key>.json sidecar holding the owner.
 * With object storage (S3) uploadUrl is a signed bucket URL, so large files never pass through
 * the app; the size and file type are checked when the upload is first used. Locally,
 * PUT /uploads/:key receives the file. Uploads nobody used are removed after a day.
 */

export type UploadMeta = {
  userId: string;
  fileName: string;
  contentType: UploadContentType;
  declaredSize: number;
  size?: number;
  completedAt?: string;
};

export const upload_data_key = (key: string) => `uploads/${key}.bin`;

export const upload_meta_key = (key: string) => `uploads/${key}.json`;

export const KEY_RE = /^[0-9a-f-]{36}$/;

/**
 * Largest file accepted: the app's limit per file type, lowered when the storage has its own
 * cap (STORAGE_MAX_FILE_MB).
 */
export function upload_limit(type: UploadContentType) {
  const cap = storage_max_file_mb();
  return cap ? Math.min(max_upload_bytes(type), cap * 1024 * 1024) : max_upload_bytes(type);
}

export const too_large = (type: UploadContentType) =>
  new HttpError(413, "file_too_large", `Files up to ${format_bytes(upload_limit(type))} are supported`);

/** The upload's sidecar if it exists and belongs to `userId`, else null. */
export async function load_upload(key: string, user_id: string): Promise<UploadMeta | null> {
  const meta = KEY_RE.test(key) ? await get_json<UploadMeta>(upload_meta_key(key)) : null;
  return meta && meta.userId === user_id ? meta : null;
}

/** Loads a finished upload that belongs to `userId`, or throws 400. Used by create handlers. */
export async function require_completed_upload(key: string, user_id: string, contentType: UploadContentType | readonly UploadContentType[]) {
  const meta = await load_upload(key, user_id);
  if (!meta) throw bad_request("Upload not found");
  if (!meta.completedAt && remote) Object.assign(meta, await check_remote_file(upload_data_key(key), meta));
  if (!meta.completedAt) throw bad_request("Upload has not finished");
  const allowed: readonly UploadContentType[] = typeof contentType === "string" ? [contentType] : contentType;
  if (!allowed.includes(meta.contentType)) throw bad_request(`Expected a ${allowed.join(" or ")} upload`);
  return meta;
}

/**
 * Checks a file the browser put straight into the bucket (at `file_key`: where it was uploaded,
 * or where it was moved to). Not written back as complete: the caller moves the file and
 * removes its note straight away.
 */
async function check_remote_file(file_key: string, meta: UploadMeta): Promise<UploadMeta> {
  const info = await file_probe(file_key, 5); // size and the "%PDF-" signature, one request
  if (!info) throw bad_request("Upload has not finished");
  const reject = async (err: Error) => {
    await delete_file(file_key);
    throw err;
  };
  if (info.size === 0) await reject(bad_request("The file is empty"));
  if (info.size > upload_limit(meta.contentType)) await reject(too_large(meta.contentType));
  if (meta.contentType === "application/pdf" && !info.head.equals(Buffer.from("%PDF-"))) {
    await reject(bad_request("This file is not a PDF"));
  }
  return { ...meta, size: info.size, completedAt: new Date().toISOString() };
}

/**
 * Moves a finished upload to its final place and forgets it. In a bucket the uploader can still
 * write to the old place until the signed link ends, so the file is checked again where it now is.
 */
export async function claim_upload(key: string, meta: UploadMeta, to_key: string): Promise<UploadMeta> {
  await move_file(upload_data_key(key), to_key);
  await delete_file(upload_meta_key(key));
  return remote ? check_remote_file(to_key, meta) : meta;
}

/** At most 200 uploads started per user per hour. */
export const limit_uploads = (user_id: string) => rate_limit(`upload:${user_id}`, 200, 60 * 60_000, "Too many uploads in the last hour. Try again later.");
