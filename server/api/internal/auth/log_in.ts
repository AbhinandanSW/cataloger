import { db, schema } from "@/server/db/client";
import { CHALLENGE_TTL_MS, checkAgainstDummyPassword, toPublicUser } from "@/server/services/auth";
import { newSessionToken, verifyPassword } from "@/server/services/password";
import {
    loginBody,
    type LoginTwoStepRequired,
} from "@/types/api";
import { eq, lt } from "drizzle-orm";
import { HttpError, json, parseBody } from "@/server/http/responses";
import type { HandlerContext } from "@/server/http/router";
import { createSession } from "@/server/auth/session";

/** POST /auth/login — Verify password, set session cookie. */
export async function log_in({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, loginBody);
  const email = body.email; // trimmed + lowercased by the schema
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));

  if (!user) {
    await checkAgainstDummyPassword(body.password);
    throw new HttpError(401, "invalid_credentials", "Email or password is incorrect");
  }
  if (!(await verifyPassword(body.password, user.passwordHash))) {
    throw new HttpError(401, "invalid_credentials", "Email or password is incorrect");
  }

  if (user.totpEnabledAt) {
    // Password is right; the session waits for the code from the authenticator app.
    const { token, tokenHash } = newSessionToken();
    await db.delete(schema.loginChallenges).where(lt(schema.loginChallenges.expiresAt, new Date()));
    await db.insert(schema.loginChallenges).values({ userId: user.id, tokenHash, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) });
    return json({ twoStepRequired: true, challenge: token } satisfies LoginTwoStepRequired);
  }

  const cookie = await createSession(user.id);
  return json({ user: toPublicUser(user) }, { headers: { "Set-Cookie": cookie } });
}
