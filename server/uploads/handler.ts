import { presignUploadBody, type PresignResponse } from "@/types/api";
import { maxUploadBytes, type UploadContentType } from "@/types/enums";
import { API_BASE } from "@/utils/apiClient";
import { formatBytes } from "@/utils/format";
import { FileTooLargeError, deleteFile, fileProbe, getJson, putJson, putStream, remote, signedPutUrl, storageMaxFileMb } from "@/server/services/storage";
import { HttpError, badRequest, conflict, created, json, parseBody } from "../_lib/http";
import type { AuthedContext } from "../_lib/router";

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

type UploadMeta = {
  userId: string;
  fileName: string;
  contentType: UploadContentType;
  declaredSize: number;
  size?: number;
  completedAt?: string;
};

export const uploadDataKey = (key: string) => `uploads/${key}.bin`;
const uploadMetaKey = (key: string) => `uploads/${key}.json`;
const KEY_RE = /^[0-9a-f-]{36}$/;

/**
 * Largest file accepted: the app's limit per file type, lowered when the storage has its own
 * cap (STORAGE_MAX_FILE_MB; Supabase Storage defaults to its free plan's 50 MB per file).
 */
function uploadLimit(type: UploadContentType) {
  const cap = storageMaxFileMb();
  return cap ? Math.min(maxUploadBytes(type), cap * 1024 * 1024) : maxUploadBytes(type);
}

const tooLarge = (type: UploadContentType) =>
  new HttpError(413, "file_too_large", `Files up to ${formatBytes(uploadLimit(type))} are supported`);

/** The upload's sidecar if it exists and belongs to `userId`, else null. */
async function loadUpload(key: string, userId: string): Promise<UploadMeta | null> {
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
async function checkRemoteUpload(key: string, meta: UploadMeta): Promise<UploadMeta> {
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

/** POST /uploads/presign — Returns { uploadKey, uploadUrl } for a direct file upload. */
export async function presign({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, presignUploadBody);
  const maxBytes = uploadLimit(body.contentType);
  if (body.size > maxBytes) throw tooLarge(body.contentType);

  const uploadKey = crypto.randomUUID();
  const meta: UploadMeta = {
    userId: user.id,
    fileName: body.fileName,
    contentType: body.contentType,
    declaredSize: body.size,
  };
  await putJson(uploadMetaKey(uploadKey), meta);
  const uploadUrl = remote ? await signedPutUrl(uploadDataKey(uploadKey), 3600) : `${API_BASE}/uploads/${uploadKey}`;
  const res: PresignResponse = { uploadKey, uploadUrl, maxBytes };
  return created(res);
}

/** PUT /uploads/:key — Receives the raw file bytes for an upload key. */
export async function receive({ req, user, params }: AuthedContext): Promise<Response> {
  const key = params.key;
  const meta = await loadUpload(key, user.id);
  if (!meta) throw new HttpError(404, "not_found", "Upload not found");
  if (meta.completedAt) throw conflict("This upload is already complete");
  if (!req.body) throw badRequest("Request body is empty");

  let written: { size: number; head: Buffer };
  try {
    written = await putStream(uploadDataKey(key), req.body, uploadLimit(meta.contentType));
  } catch (err) {
    if (err instanceof FileTooLargeError) throw tooLarge(meta.contentType);
    throw err;
  }

  if (meta.contentType === "application/pdf" && !written.head.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    await deleteFile(uploadDataKey(key));
    throw badRequest("This file is not a PDF");
  }
  if (written.size === 0) throw badRequest("The file is empty");

  await putJson(uploadMetaKey(key), { ...meta, size: written.size, completedAt: new Date().toISOString() });
  return json({ uploadKey: key, size: written.size });
}
