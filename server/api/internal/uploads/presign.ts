import { putJson, remote, signedPutUrl } from "@/server/services/storage";
import { UploadMeta, tooLarge, uploadDataKey, uploadLimit, uploadMetaKey } from "@/server/services/uploads";
import { presignUploadBody, type PresignResponse } from "@/types/api";
import { INTERNAL_API_BASE } from "@/common/api_client";
import { created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** POST /uploads/presign — Returns { uploadKey, uploadUrl } for a direct file upload. */
export async function presign_upload({ req, user }: AuthedContext): Promise<Response> {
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
  const uploadUrl = remote ? await signedPutUrl(uploadDataKey(uploadKey), 3600) : `${INTERNAL_API_BASE}/uploads/${uploadKey}`;
  const res: PresignResponse = { uploadKey, uploadUrl, maxBytes };
  return created(res);
}
