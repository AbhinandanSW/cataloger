import type { HandlerContext } from "@/server/http/router";
import { clearSessionCookie, destroySession } from "@/server/auth/session";

/** POST /auth/logout — Delete session, clear cookie. */
export async function log_out({ req }: HandlerContext): Promise<Response> {
  await destroySession(req);
  return new Response(null, { status: 204, headers: { "Set-Cookie": clearSessionCookie() } });
}
