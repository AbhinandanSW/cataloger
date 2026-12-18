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
import { assert_under_limit, client_ip, count_hit } from "@/server/http/rate_limit";

/** Wrong passwords allowed per account and per network address in WINDOW_MS. */
const MAX_FAILURES_PER_EMAIL = 10;
const MAX_FAILURES_PER_IP = 50;
const WINDOW_MS = 15 * 60_000;
const SLOW_DOWN = "Too many wrong passwords. Wait 15 minutes, or reset your password.";

/** POST /auth/login — Verify password, set session cookie. */
export async function log_in({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, login_body);
  const email = body.email; // trimmed + lowercased by the schema
  // Only wrong passwords count, so someone who signs in correctly is never slowed down.
  const keys = [`login:${email}`, `login-ip:${client_ip(req)}`] as const;
  await assert_under_limit(keys[0], MAX_FAILURES_PER_EMAIL, SLOW_DOWN);
  await assert_under_limit(keys[1], MAX_FAILURES_PER_IP, SLOW_DOWN);
  const wrong = async () => {
    await Promise.all(keys.map((k) => count_hit(k, WINDOW_MS)));
    return new HttpError(401, "invalid_credentials", "Email or password is incorrect");
  };

  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (!user) {
    await check_against_dummy_password(body.password);
    throw await wrong();
  }
  if (!(await verify_password(body.password, user.passwordHash))) throw await wrong();

  if (user.totpEnabledAt) {
    // Password is right; the session waits for the code from the authenticator app.
    const { token, tokenHash } = new_session_token();
    await db.delete(schema.login_challenges).where(lt(schema.login_challenges.expiresAt, new Date()));
    await db.insert(schema.login_challenges).values({ userId: user.id, tokenHash, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) });
    return json({ twoStepRequired: true, challenge: token } satisfies LoginTwoStepRequired);
  }

  const cookie = await create_session(user.id);
  return json({ user: to_public_user(user) }, { headers: { "Set-Cookie": cookie } });
}
