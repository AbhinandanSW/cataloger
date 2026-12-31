import { db, schema } from "@/server/db/client";
import { CHALLENGE_ATTEMPTS, check_second_factor, to_public_user, wrong_code } from "@/server/services/auth";
import { hash_token } from "@/server/services/password";
import {
    login_two_step_body,
} from "@/types/api";
import { and, eq, gt, sql } from "drizzle-orm";
import { HttpError, json, parse_body } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { signed_in_headers } from "@/server/auth/known_device";
import { create_session } from "@/server/auth/session";
import { begin_attempt } from "@/server/http/rate_limit";

/** Wrong codes per account in 15 minutes, across sign-ins (each sign-in also allows only five). */
const MAX_WRONG_CODES = 15;

/** POST /auth/login/two-step — The code after the password. Five tries per sign-in, 15 per account per 15 minutes. */
export async function log_in_two_step({ req }: HandlerContext): Promise<Response> {
  const body = await parse_body(req, login_two_step_body);
  const c = schema.login_challenges;
  const [challenge] = await db
    .update(c)
    .set({ attempts: sql`${c.attempts} + 1` })
    .where(and(eq(c.tokenHash, hash_token(body.challenge)), gt(c.expiresAt, new Date())))
    .returning();
  if (!challenge) throw new HttpError(400, "expired", "This sign-in has expired. Enter your email and password again.");
  if (challenge.attempts > CHALLENGE_ATTEMPTS) {
    await db.delete(c).where(eq(c.id, challenge.id));
    throw new HttpError(429, "too_many_attempts", "Too many wrong codes. Enter your email and password again.");
  }
  const limit_key = `two-step:${challenge.userId}`;
  // Counted before the check, so parallel guesses cannot pass the limit; a right code gives it back.
  const code_try = await begin_attempt(limit_key, MAX_WRONG_CODES, 15 * 60_000, "Too many wrong codes. Wait 15 minutes and try again.");
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, challenge.userId));
  if (!user?.totpEnabledAt || !(await check_second_factor(user, body.code))) throw wrong_code();
  await code_try.release();

  await db.delete(c).where(eq(c.id, challenge.id));
  const cookie = await create_session(user.id, user.passwordHash);
  if (!cookie) throw new HttpError(400, "expired", "This sign-in has expired. Enter your email and password again.");
  return json({ user: to_public_user(user) }, { headers: signed_in_headers(cookie, user) });
}
