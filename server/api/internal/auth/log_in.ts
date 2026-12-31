import { db, schema } from "@/server/db/client";
import { CHALLENGE_TTL_MS, check_against_dummy_password, to_public_user } from "@/server/services/auth";
import { new_session_token, verify_password } from "@/server/services/password";
import {
    login_body,
    type LoginTwoStepRequired,
} from "@/types/api";
import { desc, eq, inArray, lt } from "drizzle-orm";
import { HttpError, json, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { is_known_device, signed_in_headers } from "@/server/auth/known_device";
import { create_session } from "@/server/auth/session";
import { begin_attempt, client_ip } from "@/server/http/rate_limit";

/** Wrong passwords allowed per account and per network address in WINDOW_MS. */
const MAX_FAILURES_PER_EMAIL = 10;
const MAX_FAILURES_PER_IP = 50;
/** Sign-ins waiting for their two-step code, per account. */
const MAX_OPEN_CHALLENGES = 5;
const WINDOW_MS = 15 * 60_000;
const SLOW_DOWN = "Too many wrong passwords. Wait 15 minutes, or reset your password.";

/** POST /auth/login — Verify password, set session cookie. */
export async function log_in({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, login_body);
  const email = body.email; // trimmed + lowercased by the schema
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  // Each try is counted before the password check, so parallel tries cannot pass the limit.
  // A right password gives its count back, so someone who signs in correctly is never slowed down.
  // A browser that signed in to this account before has its own count: strangers cannot lock it out.
  const known = !!user && is_known_device(req, user);
  const ip = client_ip(req);
  const tries = [await begin_attempt(known ? `login-known:${user.id}` : `login:${email}`, MAX_FAILURES_PER_EMAIL, WINDOW_MS, SLOW_DOWN)];
  if (!known && ip !== "local") {
    try {
      tries.push(await begin_attempt(`login-ip:${ip}`, MAX_FAILURES_PER_IP, WINDOW_MS, SLOW_DOWN));
    } catch (err) {
      await tries[0].release();
      throw err;
    }
  }
  const wrong = () => new HttpError(401, "invalid_credentials", "Email or password is incorrect");

  if (!user) {
    await check_against_dummy_password(body.password);
    throw wrong();
  }
  if (!(await verify_password(body.password, user.passwordHash))) throw wrong();
  await Promise.all(tries.map((t) => t.release()));

  if (user.totpEnabledAt) {
    // Password is right; the session waits for the code from the authenticator app.
    const { token, tokenHash } = new_session_token();
    const c = schema.login_challenges;
    await db.transaction(async (tx) => {
      await tx.delete(c).where(lt(c.expiresAt, new Date()));
      const open = await tx.select({ id: c.id }).from(c).where(eq(c.userId, user.id)).orderBy(desc(c.expiresAt));
      const too_old = open.slice(MAX_OPEN_CHALLENGES - 1).map((r) => r.id);
      if (too_old.length) await tx.delete(c).where(inArray(c.id, too_old));
      await tx.insert(c).values({ userId: user.id, tokenHash, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) });
    });
    return json({ twoStepRequired: true, challenge: token } satisfies LoginTwoStepRequired);
  }

  // Tied to the hash just checked: a reset or change that lands meanwhile gets no new session.
  const cookie = await create_session(user.id, user.passwordHash);
  if (!cookie) throw wrong();
  return json({ user: to_public_user(user) }, { headers: signed_in_headers(cookie, user) });
}
