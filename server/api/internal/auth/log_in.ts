import { db, schema } from "@/server/db/client";
import { CHALLENGE_TTL_MS, check_against_dummy_password, to_public_user } from "@/server/services/auth";
import { new_session_token, verify_password } from "@/server/services/password";
import {
    login_body,
    type LoginTwoStepRequired,
} from "@/types/api";
import { eq, lt } from "drizzle-orm";
import { HttpError, json, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { create_session } from "@/server/auth/session";
import { begin_attempt, client_ip } from "@/server/http/rate_limit";

/** Wrong passwords allowed per account and per network address in WINDOW_MS. */
const MAX_FAILURES_PER_EMAIL = 10;
const MAX_FAILURES_PER_IP = 50;
const WINDOW_MS = 15 * 60_000;
const SLOW_DOWN = "Too many wrong passwords. Wait 15 minutes, or reset your password.";

/** POST /auth/login — Verify password, set session cookie. */
export async function log_in({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, login_body);
  const email = body.email; // trimmed + lowercased by the schema
  // Each try is counted before the password check, so parallel tries cannot pass the limit.
  // A right password gives its count back, so someone who signs in correctly is never slowed down.
  const ip_try = await begin_attempt(`login-ip:${client_ip(req)}`, MAX_FAILURES_PER_IP, WINDOW_MS, SLOW_DOWN);
  let email_try: Awaited<ReturnType<typeof begin_attempt>>;
  try {
    email_try = await begin_attempt(`login:${email}`, MAX_FAILURES_PER_EMAIL, WINDOW_MS, SLOW_DOWN);
  } catch (err) {
    await ip_try.release();
    throw err;
  }
  const wrong = () => new HttpError(401, "invalid_credentials", "Email or password is incorrect");

  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (!user) {
    await check_against_dummy_password(body.password);
    throw wrong();
  }
  if (!(await verify_password(body.password, user.passwordHash))) throw wrong();
  await Promise.all([ip_try.release(), email_try.release()]);

  if (user.totpEnabledAt) {
    // Password is right; the session waits for the code from the authenticator app.
    const { token, tokenHash } = new_session_token();
    await db.delete(schema.login_challenges).where(lt(schema.login_challenges.expiresAt, new Date()));
    await db.insert(schema.login_challenges).values({ userId: user.id, tokenHash, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) });
    return json({ twoStepRequired: true, challenge: token } satisfies LoginTwoStepRequired);
  }

  // Tied to the hash just checked: a reset or change that lands meanwhile gets no new session.
  const cookie = await create_session(user.id, user.passwordHash);
  if (!cookie) throw wrong();
  return json({ user: to_public_user(user) }, { headers: { "Set-Cookie": cookie } });
}
