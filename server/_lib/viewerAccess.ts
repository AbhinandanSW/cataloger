import { createHash, timingSafeEqual } from "node:crypto";
import type { Publication } from "@/types/models";
import { readCookie } from "./auth";
import { HttpError } from "./http";

/**
 * Password-protected publications.
 * After the right password, the reader gets an httpOnly cookie per publication whose value is
 * derived from the stored (salted, secret) password hash. Changing or removing the password
 * changes the hash, so every earlier unlock stops working on its own.
 */

const UNLOCK_DAYS = 30;
export const unlockCookieName = (publicationId: string) => `fb_unlock_${publicationId}`;
const unlockToken = (pub: Pick<Publication, "id" | "passwordHash">) =>
  createHash("sha256").update(`${pub.id}:${pub.passwordHash}`).digest("hex");

export function unlockCookie(pub: Pick<Publication, "id" | "passwordHash">): string {
  // In production SameSite=None so the unlock also works inside embeds on customer sites
  // (browsers only allow that over HTTPS); locally Lax is enough.
  const site = process.env.NODE_ENV === "production" ? "SameSite=None; Secure" : "SameSite=Lax";
  return `${unlockCookieName(pub.id)}=${unlockToken(pub)}; Path=/; HttpOnly; ${site}; Max-Age=${UNLOCK_DAYS * 86400}`;
}

/** True when the publication has no password, or this request carries a valid unlock cookie. */
export function isUnlocked(req: Request, pub: Pick<Publication, "id" | "passwordHash">): boolean {
  if (!pub.passwordHash) return true;
  const got = readCookie(req, unlockCookieName(pub.id));
  if (!got) return false;
  const want = unlockToken(pub);
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/** 401 that the viewer turns into a password form. */
export const passwordRequired = (pub: Pick<Publication, "name">, workspaceName: string) =>
  new HttpError(401, "password_required", "This publication is protected with a password", { name: pub.name, workspace: workspaceName });

// ---- brute-force brake: 10 wrong tries per reader and publication per 10 minutes ----

const WINDOW_MS = 10 * 60_000;
const MAX_TRIES = 10;
const tries = new Map<string, { count: number; resetAt: number }>();

export function checkUnlockRate(req: Request, publicationId: string) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${ip}:${publicationId}`;
  const now = Date.now();
  const entry = tries.get(key);
  if (!entry || entry.resetAt < now) {
    tries.set(key, { count: 1, resetAt: now + WINDOW_MS });
    if (tries.size > 10_000) for (const [k, v] of tries) if (v.resetAt < now) tries.delete(k);
    return;
  }
  entry.count++;
  if (entry.count > MAX_TRIES) throw new HttpError(429, "too_many_attempts", "Too many tries. Wait a few minutes and try again.");
}
