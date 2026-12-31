import { put_json, remote, signed_put_url } from "@/server/services/storage";
import { UploadMeta, too_large, upload_data_key, limit_uploads, upload_limit, upload_meta_key } from "@/server/services/uploads";
import { presign_upload_body, type PresignResponse } from "@/types/api";
import { INTERNAL_API_BASE } from "@/common/api_client";
import { created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /uploads/presign — Returns { uploadKey, uploadUrl } for a direct file upload. */
export async function presign_upload({ req, user }: AuthedContext): Promise<Response> {
  const body = await parse_body(req, presign_upload_body);
  const max_bytes = upload_limit(body.contentType);
  if (body.size > max_bytes) throw too_large(body.contentType);

  await limit_uploads(user.id);
  const upload_key = crypto.randomUUID();
  const meta: UploadMeta = {
    userId: user.id,
    fileName: body.fileName,
    contentType: body.contentType,
    declaredSize: body.size,
  };
  await put_json(upload_meta_key(upload_key), meta);
  const upload_url = remote ? await signed_put_url(upload_data_key(upload_key), 3600) : `${INTERNAL_API_BASE}/uploads/${upload_key}`;
  const res: PresignResponse = { uploadKey: upload_key, uploadUrl: upload_url, maxBytes: max_bytes };
  return created(res);
}
