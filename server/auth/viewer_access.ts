import { createHash, timingSafeEqual } from "node:crypto";
import type { Publication } from "@/types/models";
import { read_cookie } from "./session";
import { HttpError } from "../http/responses";
import { served_over_https } from "../http/cookies";
import { begin_attempt, client_ip } from "../http/rate_limit";

/**
 * Password-protected publications.
 * After the right password, the reader gets an httpOnly cookie per publication whose value is
 * derived from the stored (salted, secret) password hash. Changing or removing the password
 * changes the hash, so every earlier unlock stops working on its own.
 */

const UNLOCK_DAYS = 30;
export const unlock_cookie_name = (publication_id: string) => `fb_unlock_${publication_id}`;
const unlock_token = (pub: Pick<Publication, "id" | "passwordHash">) =>
  createHash("sha256").update(`${pub.id}:${pub.passwordHash}`).digest("hex");

export function unlock_cookie(pub: Pick<Publication, "id" | "passwordHash">): string {
  // Over HTTPS SameSite=None, so the unlock also works inside embeds on other sites (browsers
  // only allow that over HTTPS); otherwise Lax.
  const site = served_over_https() ? "SameSite=None; Secure" : "SameSite=Lax";
  return `${unlock_cookie_name(pub.id)}=${unlock_token(pub)}; Path=/; HttpOnly; ${site}; Max-Age=${UNLOCK_DAYS * 86400}`;
}

/** True when the publication has no password, or this request carries a valid unlock cookie. */
export function is_unlocked(req: Request, pub: Pick<Publication, "id" | "passwordHash">): boolean {
  if (!pub.passwordHash) return true;
  const got = read_cookie(req, unlock_cookie_name(pub.id));
  if (!got) return false;
  const want = unlock_token(pub);
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/** 401 that the viewer turns into a password form. */
export const password_required = (pub: Pick<Publication, "name">, workspace_name: string) =>
  new HttpError(401, "password_required", "This publication is protected with a password", { name: pub.name, workspace: workspace_name });

// ---- brute-force brake (wrong tries only; a right password gives its count back) ----

const WINDOW_MS = 10 * 60_000;

/**
 * 10 wrong tries per reader, and 100 for all readers of one publication together, per 10
 * minutes. Without a trusted proxy every reader looks the same, so only the second one applies.
 */
export async function begin_unlock(req: Request, publication_id: string) {
  const all = await begin_attempt(`unlock:${publication_id}`, 100, WINDOW_MS);
  const ip = client_ip(req);
  if (ip === "local") return all;
  try {
    const mine = await begin_attempt(`unlock:${ip}:${publication_id}`, 10, WINDOW_MS);
    return { release: async () => void (await Promise.all([all.release(), mine.release()])) };
  } catch (err) {
    await all.release();
    throw err;
  }
}
