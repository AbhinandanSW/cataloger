import type { HandlerContext } from "@/server/http/router";
import { clear_session_cookie, destroy_session } from "@/server/auth/session";

/** POST /auth/logout — Delete session, clear cookie. */
export async function log_out({ req }: HandlerContext): Promise<Response> {
  await destroy_session(req);
  return new Response(null, { status: 204, headers: { "Set-Cookie": clear_session_cookie() } });
}
