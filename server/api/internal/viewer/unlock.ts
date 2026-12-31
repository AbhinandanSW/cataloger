import { verify_password } from "@/server/services/password";
import { find_publication, is_public } from "@/server/services/viewer";
import {
    unlock_body,
} from "@/types/api";
import { begin_unlock, unlock_cookie } from "@/server/auth/viewer_access";
import { HttpError, no_content, not_found, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/**
 * POST /v/:ws/:slug/unlock — Check the password; on success set this publication's unlock
 * cookie (30 days). Wrong tries are limited per reader and per publication.
 */
export async function unlock_catalog({ req, params }: HandlerContext): Promise<Response> {
  const row = await find_publication(params.ws, params.slug);
  if (!row || !is_public(row.pub)) throw not_found("Publication");
  const { pub } = row;
  if (!pub.passwordHash) return no_content();
  const body = await parse_body(req, unlock_body);
  const attempt = await begin_unlock(req, pub.id);
  if (!(await verify_password(body.password, pub.passwordHash))) {
    throw new HttpError(401, "wrong_password", "That password is not right");
  }
  await attempt.release();
  return new Response(null, { status: 204, headers: { "Set-Cookie": unlock_cookie(pub) } });
}
