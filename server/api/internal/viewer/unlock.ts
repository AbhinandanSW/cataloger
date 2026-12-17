import { verifyPassword } from "@/server/services/password";
import { findPublication, isPublic } from "@/server/services/viewer";
import {
    unlockBody,
} from "@/types/api";
import { checkUnlockRate, unlockCookie } from "@/server/auth/viewer_access";
import { HttpError, noContent, notFound, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";

/**
 * POST /v/:ws/:slug/unlock — Check the password; on success set this publication's unlock
 * cookie (30 days). At most 10 wrong tries per reader per 10 minutes.
 */
export async function unlock_catalog({ req, params }: HandlerContext): Promise<Response> {
  const row = await findPublication(params.ws, params.slug);
  if (!row || !isPublic(row.pub)) throw notFound("Publication");
  const { pub } = row;
  if (!pub.passwordHash) return noContent();
  checkUnlockRate(req, pub.id);
  const body = await parseBody(req, unlockBody);
  if (!(await verifyPassword(body.password, pub.passwordHash))) {
    throw new HttpError(401, "wrong_password", "That password is not right");
  }
  return new Response(null, { status: 204, headers: { "Set-Cookie": unlockCookie(pub) } });
}
