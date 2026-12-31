import { lt, sql } from "drizzle-orm";
import { db, query, schema } from "@/server/db/client";
import { HttpError } from "./responses";

/**
 * Brakes for sign-in, password tries, checkout codes, uploads and analytics beacons: at most
 * `max` calls per key in `window_ms`. Counts live in the `rate_limits` table, so they survive a
 * restart.
 */

/** How many proxies of your own stand in front of the app (TRUST_PROXY, default 0). */
const TRUSTED_PROXIES = Math.max(0, Math.floor(Number(process.env.TRUST_PROXY)) || 0);

/**
 * The caller's address, for rate limits. X-Forwarded-For is written by the client unless a proxy
 * of yours adds to it, so it is ignored until TRUST_PROXY says how many proxies there are; then
 * the entry that the outermost of them wrote counts, never one the client sent along. Without a
 * trusted proxy every caller is "local" and shares one count.
 */
export function client_ip(req: Request): string {
  if (TRUSTED_PROXIES === 0) return "local";
  const hops = (req.headers.get("x-forwarded-for") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  return hops.at(-TRUSTED_PROXIES)?.slice(0, 64) ?? "local";
}

const too_many = (message: string) => new HttpError(429, "too_many_attempts", message);
const DEFAULT_MESSAGE = "Too many tries. Wait a few minutes and try again.";

/** Counts one call for `key` and returns the count in the current window. */
export async function count_hit(key: string, window_ms: number): Promise<number> {
  const now = Date.now();
  const [row] = await query<{ count: number }>(
    sql`INSERT INTO rate_limits (key, count, reset_at)
        VALUES (${key}, 1, ${now + window_ms})
        ON CONFLICT (key) DO UPDATE SET
          count = CASE WHEN rate_limits.reset_at < ${now} THEN 1 ELSE rate_limits.count + 1 END,
          reset_at = CASE WHEN rate_limits.reset_at < ${now} THEN excluded.reset_at ELSE rate_limits.reset_at END
        RETURNING count`,
  );
  // Now and then, drop windows that are over so the table stays small.
  if (Math.random() < 0.01) await db.delete(schema.rate_limits).where(lt(schema.rate_limits.resetAt, new Date()));
  return row?.count ?? 1;
}

/** Counts this call; 429 once `key` has had more than `max` calls in the window. */
export async function rate_limit(key: string, max: number, window_ms: number, message = DEFAULT_MESSAGE) {
  if ((await count_hit(key, window_ms)) > max) throw too_many(message);
}

/**
 * Failed-try limit that holds under parallel requests: the try is counted before the slow check
 * (a password or code), so at most `max` tries are in flight or failed per window. Call
 * `release()` when the try was right, so right tries never use up the limit.
 */
export async function begin_attempt(key: string, max: number, window_ms: number, message = DEFAULT_MESSAGE) {
  if ((await count_hit(key, window_ms)) > max) {
    await release_attempt(key);
    throw too_many(message);
  }
  return { release: () => release_attempt(key) };
}

async function release_attempt(key: string) {
  await query(sql`UPDATE rate_limits SET count = max(count - 1, 0) WHERE key = ${key} AND reset_at >= ${Date.now()}`);
}
