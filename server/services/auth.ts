import { db, schema, type Executor } from "@/server/db/client";
import { hash_password, hash_token, verify_password } from "@/server/services/password";
import { match_totp, normalize_recovery_code } from "@/server/services/totp";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { HttpError } from "@/server/http/responses";
import { begin_attempt } from "@/server/http/rate_limit";

export const to_public_user = (u: { id: string; email: string; name: string }) => ({ id: u.id, email: u.email, name: u.name });

let dummy_hash: Promise<string> | null = null;

/** Spends the same time on an unknown email as on a wrong password, so emails can't be probed. */
export async function check_against_dummy_password(password: string) {
  dummy_hash ??= hash_password("not-a-real-password");
  await verify_password(password, await dummy_hash);
}

export const CHALLENGE_TTL_MS = 10 * 60_000;

export const CHALLENGE_ATTEMPTS = 5;

export const wrong_code = () =>
  new HttpError(400, "wrong_code", "That code is not right. Check that your phone's clock is correct, or use a recovery code.", { field: "code" });

/**
 * Checks a code for the user: a 6-digit app code (each one works once) or one of the recovery
 * codes (removed when used). Returns false if neither matches.
 */
export async function check_second_factor(user: typeof schema.users.$inferSelect, code: string): Promise<boolean> {
  if (!user.totpSecret) return false;
  const u = schema.users;
  const step = match_totp(user.totpSecret, code);
  if (step != null) {
    const [ok] = await db
      .update(u)
      .set({ totpLastStep: step })
      .where(and(eq(u.id, user.id), or(isNull(u.totpLastStep), lt(u.totpLastStep, step))))
      .returning({ id: u.id });
    return !!ok;
  }
  const hash = hash_token(normalize_recovery_code(code));
  if (!(user.recoveryCodes ?? []).includes(hash)) return false;
  // Removed in SQL, so two requests cannot both use the same code.
  const [ok] = await db
    .update(u)
    .set({ recoveryCodes: sql`(SELECT json_group_array(value) FROM json_each(${u.recoveryCodes}) WHERE value <> ${hash})` })
    .where(and(eq(u.id, user.id), sql`EXISTS (SELECT 1 FROM json_each(${u.recoveryCodes}) WHERE value = ${hash})`))
    .returning({ id: u.id });
  return !!ok;
}

/**
 * Checks the signed-in user's password before a change to how they sign in, at most 10 wrong
 * tries per 15 minutes, and returns the user row. 400 when it is wrong.
 */
export async function confirm_password(user_id: string, password: string, field = "password") {
  const attempt = await begin_attempt(`confirm-password:${user_id}`, 10, 15 * 60_000, "Too many wrong passwords. Wait 15 minutes and try again.");
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user_id));
  if (!row || !(await verify_password(password, row.passwordHash))) {
    throw new HttpError(400, "wrong_password", "Your password is not correct", { field });
  }
  await attempt.release();
  return row;
}

/** Ends everything that could still sign in with an older password: open reset links and half-done sign-ins. */
export async function void_pending_sign_ins(tx: Executor, user_id: string) {
  await tx
    .update(schema.password_resets)
    .set({ usedAt: new Date() })
    .where(and(eq(schema.password_resets.userId, user_id), isNull(schema.password_resets.usedAt)));
  await tx.delete(schema.login_challenges).where(eq(schema.login_challenges.userId, user_id));
}

export const RESET_TTL_MS = 60 * 60_000;

// links work for an hour
export const RESETS_PER_HOUR = 3;
