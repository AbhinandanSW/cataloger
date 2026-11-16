import { and, count, eq, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import QRCode from "qrcode";
import { db, schema } from "@/db/client";
import {
  changePasswordBody,
  disableTwoStepBody,
  enableTwoStepBody,
  forgotPasswordBody,
  loginBody,
  loginTwoStepBody,
  resetPasswordBody,
  signupBody,
  updateMeBody,
  type LoginTwoStepRequired,
  type MeResponse,
  type TwoStepSetup,
  type TwoStepStatus,
} from "@/types/api";
import { sendMail } from "@/server/services/mail";
import { hashPassword, hashToken, newSessionToken, verifyPassword } from "@/server/services/password";
import { matchTotp, newRecoveryCodes, newTotpSecret, normalizeRecoveryCode, otpauthUrl } from "@/server/services/totp";
import { clearSessionCookie, createSession, currentSessionHash, destroySession, listUserWorkspaces } from "../_lib/auth";
import { HttpError, conflict, json, parseBody } from "../_lib/http";
import type { AuthedContext, HandlerContext } from "../_lib/router";

const toPublicUser = (u: { id: string; email: string; name: string }) => ({ id: u.id, email: u.email, name: u.name });

/** POST /auth/signup — Create account + first session cookie. */
export async function signup({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, signupBody);
  const email = body.email; // trimmed + lowercased by the schema

  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (existing) throw conflict("An account with this email already exists");

  const [user] = await db
    .insert(schema.users)
    .values({ email, name: body.name, passwordHash: await hashPassword(body.password) })
    .returning();

  const cookie = await createSession(user.id);
  return json({ user: toPublicUser(user) }, { status: 201, headers: { "Set-Cookie": cookie } });
}

// Used to spend the same time on unknown emails as on wrong passwords.
let dummyHash: Promise<string> | null = null;

/** POST /auth/login — Verify password, set session cookie. */
export async function login({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, loginBody);
  const email = body.email; // trimmed + lowercased by the schema
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));

  if (!user) {
    dummyHash ??= hashPassword("not-a-real-password");
    await verifyPassword(body.password, await dummyHash);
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

const CHALLENGE_TTL_MS = 10 * 60_000;
const CHALLENGE_ATTEMPTS = 5;
const wrongCode = () =>
  new HttpError(400, "wrong_code", "That code is not right. Check that your phone's clock is correct, or use a recovery code.", { field: "code" });

/**
 * Checks a code for the user: a 6-digit app code (each one works once) or one of the recovery
 * codes (removed when used). Returns false if neither matches.
 */
async function checkSecondFactor(user: typeof schema.users.$inferSelect, code: string): Promise<boolean> {
  if (!user.totpSecret) return false;
  const u = schema.users;
  const step = matchTotp(user.totpSecret, code);
  if (step != null) {
    const [ok] = await db
      .update(u)
      .set({ totpLastStep: step })
      .where(and(eq(u.id, user.id), or(isNull(u.totpLastStep), lt(u.totpLastStep, step))))
      .returning({ id: u.id });
    return !!ok;
  }
  const hash = hashToken(normalizeRecoveryCode(code));
  if (!(user.recoveryCodes ?? []).includes(hash)) return false;
  // Removed in SQL, so two requests cannot both use the same code.
  const [ok] = await db
    .update(u)
    .set({ recoveryCodes: sql`${u.recoveryCodes} - ${hash}::text` })
    .where(and(eq(u.id, user.id), sql`${u.recoveryCodes} ? ${hash}::text`))
    .returning({ id: u.id });
  return !!ok;
}

/** POST /auth/login/two-step — The code after the password. Five tries per sign-in. */
export async function loginTwoStep({ req }: HandlerContext): Promise<Response> {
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

/** GET /me/two-step — Whether two-step login is on. */
export async function twoStepStatus({ user }: AuthedContext): Promise<Response> {
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  return json({ enabled: !!row?.totpEnabledAt, recoveryCodesLeft: row?.recoveryCodes?.length ?? 0 } satisfies TwoStepStatus);
}

/** POST /me/two-step/setup — A new secret and QR code to scan. Nothing changes until /enable. */
export async function twoStepSetup({ user }: AuthedContext): Promise<Response> {
  const [row] = await db.select({ enabledAt: schema.users.totpEnabledAt }).from(schema.users).where(eq(schema.users.id, user.id));
  if (row?.enabledAt) throw conflict("Two-step login is already on. Turn it off first to move it to a new phone.");
  const secret = newTotpSecret();
  await db.update(schema.users).set({ totpSecret: secret }).where(eq(schema.users.id, user.id));
  const url = otpauthUrl(secret, user.email);
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return json({ secret, otpauthUrl: url, qrSvg } satisfies TwoStepSetup);
}

/** POST /me/two-step/enable — Confirms the app works with one code; returns recovery codes once. */
export async function twoStepEnable({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, enableTwoStepBody);
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!row) throw new HttpError(401, "unauthorized", "Sign in again");
  if (row.totpEnabledAt) throw conflict("Two-step login is already on.");
  if (!row.totpSecret) throw new HttpError(400, "no_setup", "Start the setup first.");
  const step = matchTotp(row.totpSecret, body.code);
  if (step == null) throw wrongCode();
  const codes = newRecoveryCodes();
  await db
    .update(schema.users)
    .set({ totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: codes.map((x) => hashToken(normalizeRecoveryCode(x))) })
    .where(eq(schema.users.id, user.id));
  await sendMail({
    to: row.email,
    subject: "Two-step login is on",
    text: `Hi ${row.name},\n\nTwo-step login is now on for your Flipbook Studio account. Signing in will ask for a code from your authenticator app.\n\nIf this was not you, reset your password right away and contact your workspace owner.\n`,
  }).catch((err) => console.error("[auth] two-step email", err));
  return json({ recoveryCodes: codes });
}

/** POST /me/two-step/disable — Turns two-step login off (needs the password). */
export async function twoStepDisable({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, disableTwoStepBody);
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!row || !(await verifyPassword(body.password, row.passwordHash))) {
    throw new HttpError(400, "wrong_password", "Your password is not correct", { field: "password" });
  }
  await db
    .update(schema.users)
    .set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: null })
    .where(eq(schema.users.id, user.id));
  if (row.totpEnabledAt) {
    await sendMail({
      to: row.email,
      subject: "Two-step login is off",
      text: `Hi ${row.name},\n\nTwo-step login was turned off for your Flipbook Studio account. Signing in now needs only your password.\n\nIf this was not you, reset your password right away.\n`,
    }).catch((err) => console.error("[auth] two-step email", err));
  }
  return new Response(null, { status: 204 });
}

/** POST /auth/logout — Delete session, clear cookie. */
export async function logout({ req }: HandlerContext): Promise<Response> {
  await destroySession(req);
  return new Response(null, { status: 204, headers: { "Set-Cookie": clearSessionCookie() } });
}

/** GET /me — Current user and the workspaces they belong to. */
export async function me({ user }: AuthedContext): Promise<Response> {
  const body: MeResponse = { user, workspaces: await listUserWorkspaces(user.id) };
  return json(body);
}

/** PATCH /me — Change your display name. */
export async function updateMe({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, updateMeBody);
  const [updated] = await db.update(schema.users).set({ name: body.name }).where(eq(schema.users.id, user.id)).returning();
  return json({ user: toPublicUser(updated) });
}

/**
 * POST /me/password — Change your password (needs the current one). Signs out every other
 * session of this account; this browser stays signed in.
 */
export async function changePassword({ req, user }: AuthedContext): Promise<Response> {
  const body = await parseBody(req, changePasswordBody);
  const [row] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, user.id));
  if (!row || !(await verifyPassword(body.currentPassword, row.passwordHash))) {
    throw new HttpError(400, "wrong_password", "Your current password is not correct", { field: "currentPassword" });
  }
  const keep = currentSessionHash(req);
  const passwordHash = await hashPassword(body.newPassword);
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, user.id));
    await tx
      .delete(schema.sessions)
      .where(keep ? and(eq(schema.sessions.userId, user.id), ne(schema.sessions.tokenHash, keep)) : eq(schema.sessions.userId, user.id));
  });
  return new Response(null, { status: 204 });
}

const RESET_TTL_MS = 60 * 60_000; // links work for an hour
const RESETS_PER_HOUR = 3;

/**
 * POST /auth/forgot — Email a one-time reset link. Always answers 204, so nobody can find
 * out which emails have an account. At most 3 links per account per hour.
 */
export async function forgotPassword({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, forgotPasswordBody);
  const [user] = await db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(eq(schema.users.email, body.email));
  if (!user) return new Response(null, { status: 204 });

  const [{ recent }] = await db
    .select({ recent: count() })
    .from(schema.passwordResets)
    .where(and(eq(schema.passwordResets.userId, user.id), gt(schema.passwordResets.createdAt, new Date(Date.now() - 60 * 60_000))));
  if (recent >= RESETS_PER_HOUR) return new Response(null, { status: 204 });

  const { token, tokenHash } = newSessionToken();
  await db.insert(schema.passwordResets).values({ userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TTL_MS) });
  const origin = process.env.APP_URL ?? new URL(req.url).origin;
  const link = `${origin}/reset-password?token=${token}`;
  await sendMail({
    to: user.email,
    subject: "Reset your Flipbook Studio password",
    text: `Hi ${user.name},\n\nSomeone (hopefully you) asked to reset your password. Open this link within an hour to choose a new one:\n\n${link}\n\nIf it was not you, ignore this email; your password stays the same.\n`,
  });
  return new Response(null, { status: 204 });
}

/**
 * POST /auth/reset — Set a new password with a link from /auth/forgot. The link works once;
 * every existing session is signed out and this browser is signed in.
 */
export async function resetPassword({ req }: HandlerContext): Promise<Response> {
  const body = await parseBody(req, resetPasswordBody);
  const [reset] = await db
    .select()
    .from(schema.passwordResets)
    .where(
      and(
        eq(schema.passwordResets.tokenHash, hashToken(body.token)),
        isNull(schema.passwordResets.usedAt),
        gt(schema.passwordResets.expiresAt, new Date()),
      ),
    );
  if (!reset) throw new HttpError(400, "invalid_token", "This link has expired or was already used. Ask for a new one.");

  const passwordHash = await hashPassword(body.password);
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, reset.userId));
    // This link and any other open links for the account stop working.
    await tx
      .update(schema.passwordResets)
      .set({ usedAt: new Date() })
      .where(and(eq(schema.passwordResets.userId, reset.userId), isNull(schema.passwordResets.usedAt)));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, reset.userId));
  });
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, reset.userId));
  const cookie = await createSession(user.id);
  return json({ user: toPublicUser(user) }, { headers: { "Set-Cookie": cookie } });
}
