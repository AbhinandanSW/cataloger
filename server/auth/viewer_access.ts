import { createHash, timingSafeEqual } from "node:crypto";
import type { Publication } from "@/types/models";
import { read_cookie } from "./session";
import { HttpError } from "../http/responses";
import { client_ip, rate_limit } from "../http/rate_limit";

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
  // In production SameSite=None so the unlock also works inside embeds on customer sites
  // (browsers only allow that over HTTPS); locally Lax is enough.
  const site = process.env.NODE_ENV === "production" ? "SameSite=None; Secure" : "SameSite=Lax";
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

// ---- brute-force brake: 10 tries per reader and publication per 10 minutes (shared table) ----

export async function check_unlock_rate(req: Request, publication_id: string) {
  await rate_limit(`unlock:${client_ip(req)}:${publication_id}`, 10, 10 * 60_000);
}
