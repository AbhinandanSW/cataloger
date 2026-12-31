import { createHash, timingSafeEqual } from "node:crypto";
import { served_over_https } from "@/server/http/cookies";
import { read_cookie } from "./session";

/**
 * A cookie that says "this browser has signed in to this account before". Wrong passwords are
 * limited per account, so anybody could lock someone out by guessing on purpose; browsers with
 * this cookie have a limit of their own and can still sign in. It opens nothing by itself, and a
 * changed password ends it (its value is derived from the stored hash).
 */
const COOKIE = "wz_known";
const DAYS = 365;

type Account = { id: string; passwordHash: string };
const value_for = (user: Account) => createHash("sha256").update(`known-device:${user.id}:${user.passwordHash}`).digest("hex");

export const known_device_cookie = (user: Account) =>
  `${COOKIE}=${value_for(user)}; Path=/api/internal/auth; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${served_over_https() ? "; Secure" : ""}`;

export function is_known_device(req: Request, user: Account): boolean {
  const got = read_cookie(req, COOKIE);
  const want = value_for(user);
  return !!got && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/** Response headers that set the session cookie and mark the browser as known. */
export function signed_in_headers(session_cookie: string, user: Account): Headers {
  const headers = new Headers({ "Set-Cookie": session_cookie });
  headers.append("Set-Cookie", known_device_cookie(user));
  return headers;
}
