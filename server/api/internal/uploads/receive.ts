import { FileTooLargeError, deleteFile, putJson, putStream } from "@/server/services/storage";
import { loadUpload, tooLarge, uploadDataKey, uploadLimit, uploadMetaKey } from "@/server/services/uploads";
import { HttpError, badRequest, conflict, json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PUT /uploads/:key — Receives the raw file bytes for an upload key. */
export async function receive_upload({ req, user, params }: AuthedContext): Promise<Response> {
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
