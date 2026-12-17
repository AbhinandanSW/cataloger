import { deleteFile, fileProbe, getJson, remote, storageMaxFileMb } from "@/server/services/storage";
import { maxUploadBytes, type UploadContentType } from "@/types/enums";
import { formatBytes } from "@/common/format";
import { HttpError, badRequest } from "@/server/http/responses";

/**
 * Direct file uploads.
 *   1. POST /uploads/presign  -> { uploadKey, uploadUrl }
 *   2. PUT  uploadUrl  (raw file bytes as the body)
 *   3. Pass uploadKey to e.g. POST /workspaces/:ws/publications
 * Files land in uploads/<key>.bin with a <key>.json sidecar holding the owner.
 * With remote storage (R2/S3) uploadUrl is a signed bucket URL, so large files never pass
 * through the web server (Vercel limits request bodies to a few MB); the size and file type
 * are checked when the upload is first used. Locally, PUT /uploads/:key receives the file.
 */

export type UploadMeta = {
  userId: string;
  fileName: string;
  contentType: UploadContentType;
  declaredSize: number;
  size?: number;
  completedAt?: string;
};

export const uploadDataKey = (key: string) => `uploads/${key}.bin`;

export const uploadMetaKey = (key: string) => `uploads/${key}.json`;

export const KEY_RE = /^[0-9a-f-]{36}$/;

/**
 * Largest file accepted: the app's limit per file type, lowered when the storage has its own
 * cap (STORAGE_MAX_FILE_MB; Supabase Storage defaults to its free plan's 50 MB per file).
 */
export function uploadLimit(type: UploadContentType) {
  const cap = storageMaxFileMb();
  return cap ? Math.min(maxUploadBytes(type), cap * 1024 * 1024) : maxUploadBytes(type);
}

export const tooLarge = (type: UploadContentType) =>
  new HttpError(413, "file_too_large", `Files up to ${formatBytes(uploadLimit(type))} are supported`);

/** The upload's sidecar if it exists and belongs to `userId`, else null. */
export async function loadUpload(key: string, userId: string): Promise<UploadMeta | null> {
  const meta = KEY_RE.test(key) ? await getJson<UploadMeta>(uploadMetaKey(key)) : null;
  return meta && meta.userId === userId ? meta : null;
}

/** Loads a finished upload that belongs to `userId`, or throws 400. Used by create handlers. */
export async function requireCompletedUpload(key: string, userId: string, contentType: UploadContentType | readonly UploadContentType[]) {
  const meta = await loadUpload(key, userId);
  if (!meta) throw badRequest("Upload not found");
  if (!meta.completedAt && remote) Object.assign(meta, await checkRemoteUpload(key, meta));
  if (!meta.completedAt) throw badRequest("Upload has not finished");
  const allowed: readonly UploadContentType[] = typeof contentType === "string" ? [contentType] : contentType;
  if (!allowed.includes(meta.contentType)) throw badRequest(`Expected a ${allowed.join(" or ")} upload`);
  return meta;
}

/**
 * Checks a file the browser put straight into the bucket. Not written back as complete: the
 * caller moves the file and removes its note straight away.
 */
export async function checkRemoteUpload(key: string, meta: UploadMeta): Promise<UploadMeta> {
  const info = await fileProbe(uploadDataKey(key), 5); // size and the "%PDF-" signature, one request
  if (!info) throw badRequest("Upload has not finished");
  const reject = async (err: Error) => {
    await deleteFile(uploadDataKey(key));
    throw err;
  };
  if (info.size === 0) await reject(badRequest("The file is empty"));
  if (info.size > uploadLimit(meta.contentType)) await reject(tooLarge(meta.contentType));
  if (meta.contentType === "application/pdf" && !info.head.equals(Buffer.from("%PDF-"))) {
    await reject(badRequest("This file is not a PDF"));
  }
  return { ...meta, size: info.size, completedAt: new Date().toISOString() };
}

/** Removes the sidecar once an upload has been moved to its final place. */
export const forgetUpload = (key: string) => deleteFile(uploadMetaKey(key));
