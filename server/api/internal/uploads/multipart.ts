import { get_json, put_json } from "@/server/services/storage";
import { KEY_RE, limit_uploads, too_large, upload_limit, upload_meta_key, type UploadMeta } from "@/server/services/uploads";
import {
  abort_multipart,
  complete_multipart,
  multipart_of,
  multipart_response,
  new_multipart_meta,
  receive_part,
  require_local_storage,
  type MultipartMeta,
} from "@/server/services/multipart";
import { presign_upload_body } from "@/types/api";
import { HttpError, bad_request, created, json, no_content, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** The caller's upload note, or 404. */
async function own_upload(key: string, user_id: string): Promise<MultipartMeta> {
  const meta = KEY_RE.test(key) ? await get_json<MultipartMeta>(upload_meta_key(key)) : null;
  if (!meta || meta.userId !== user_id) throw new HttpError(404, "not_found", "Upload not found");
  return meta;
}

/** POST /uploads/multipart — Starts an upload sent in parts (large files). */
export async function start_multipart_upload({ req, user }: AuthedContext): Promise<Response> {
  require_local_storage();
  const body = await parse_body(req, presign_upload_body);
  const max_bytes = upload_limit(body.contentType);
  if (body.size > max_bytes) throw too_large(body.contentType);
  await limit_uploads(user.id);
  const upload_key = crypto.randomUUID();
  const meta = new_multipart_meta({ userId: user.id, fileName: body.fileName, contentType: body.contentType, declaredSize: body.size } satisfies UploadMeta);
  await put_json(upload_meta_key(upload_key), meta);
  return created(await multipart_response(upload_key, meta, max_bytes));
}

/** GET /uploads/:key/parts — Part size and the parts already received (to resume). */
export async function list_upload_parts({ user, params }: AuthedContext): Promise<Response> {
  require_local_storage();
  const meta = await own_upload(params.key, user.id);
  multipart_of(meta);
  return json(await multipart_response(params.key, meta, upload_limit(meta.contentType)));
}

/** PUT /uploads/:key/parts/:n — One part's bytes (n from 1). Sending a part again replaces it. */
export async function receive_upload_part({ req, user, params }: AuthedContext): Promise<Response> {
  require_local_storage();
  const meta = await own_upload(params.key, user.id);
  multipart_of(meta);
  if (!req.body) throw bad_request("Request body is empty");
  await receive_part(params.key, meta, Number(params.n), req.body);
  return no_content();
}

/** POST /uploads/:key/complete — Joins the parts; the upload key is then ready to use. */
export async function complete_multipart_upload({ user, params }: AuthedContext): Promise<Response> {
  require_local_storage();
  const meta = await own_upload(params.key, user.id);
  multipart_of(meta);
  const { size } = await complete_multipart(params.key, meta);
  return json({ uploadKey: params.key, size });
}

/** DELETE /uploads/:key — Cancels an unfinished upload in parts. */
export async function abort_multipart_upload({ user, params }: AuthedContext): Promise<Response> {
  require_local_storage();
  const meta = await own_upload(params.key, user.id);
  multipart_of(meta);
  await abort_multipart(params.key);
  return no_content();
}
