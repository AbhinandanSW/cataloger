import { db, schema } from "@/server/db/client";
import { CHALLENGE_ATTEMPTS, checkSecondFactor, toPublicUser, wrongCode } from "@/server/services/auth";
import { hashToken } from "@/server/services/password";
import {
    loginTwoStepBody,
} from "@/types/api";
import { and, eq, gt, sql } from "drizzle-orm";
import { HttpError, json, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { createSession } from "@/server/auth/session";

/** POST /auth/login/two-step — The code after the password. Five tries per sign-in. */
export async function log_in_two_step({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, loginTwoStepBody);
  const c = schema.loginChallenges;
  const [challenge] = await db
    .update(c)
    .set({ attempts: sql`${c.attempts} + 1` })
    .where(and(eq(c.tokenHash, hashToken(body.challenge)), gt(c.expiresAt, new Date())))
    .returning();
  if (!challenge) throw new HttpError(400, "expired", "This sign-in has expired. Enter your email and password again.");
  if (challenge.attempts > CHALLENGE_ATTEMPTS) {
    await db.delete(c).where(eq(c.id, challenge.id));
    throw new HttpError(429, "too_many_attempts", "Too many wrong codes. Enter your email and password again.");
  }
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, challenge.userId));
  if (!user?.totpEnabledAt || !(await checkSecondFactor(user, body.code))) throw wrongCode();

  await db.delete(c).where(eq(c.id, challenge.id));
  const cookie = await createSession(user.id);
  return json({ user: toPublicUser(user) }, { headers: { "Set-Cookie": cookie } });
}
