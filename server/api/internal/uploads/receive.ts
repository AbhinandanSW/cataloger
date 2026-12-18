import { FileTooLargeError, delete_file, put_json, put_stream } from "@/server/services/storage";
import { load_upload, too_large, upload_data_key, upload_limit, upload_meta_key } from "@/server/services/uploads";
import { HttpError, bad_request, conflict, json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PUT /uploads/:key — Receives the raw file bytes for an upload key. */
export async function receive_upload({ req, user, params }: AuthedContext): Promise<Response> {
  const key = params.key;
  const meta = await load_upload(key, user.id);
  if (!meta) throw new HttpError(404, "not_found", "Upload not found");
  if (meta.completedAt) throw conflict("This upload is already complete");
  if (!req.body) throw bad_request("Request body is empty");

  let written: { size: number; head: Buffer };
  try {
    written = await put_stream(upload_data_key(key), req.body, upload_limit(meta.contentType));
  } catch (err) {
    if (err instanceof FileTooLargeError) throw too_large(meta.contentType);
    throw err;
  }

  if (meta.contentType === "application/pdf" && !written.head.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    await delete_file(upload_data_key(key));
    throw bad_request("This file is not a PDF");
  }
  if (written.size === 0) throw bad_request("The file is empty");

  await put_json(upload_meta_key(key), { ...meta, size: written.size, completedAt: new Date().toISOString() });
  return json({ uploadKey: key, size: written.size });
}
