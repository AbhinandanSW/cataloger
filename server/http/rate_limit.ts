import { lt, sql } from "drizzle-orm";
import { db, query, schema } from "@/server/db/client";
import { HttpError } from "./responses";

/**
 * Brakes for public endpoints (sign-in, password tries, checkout codes, analytics beacons):
 * at most `max` calls per key in `window_ms`. Counts live in the `rate_limits` table, so every
 * server instance shares them (the embedded database too).
 */

export const client_ip = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

const too_many = (message: string) => new HttpError(429, "too_many_attempts", message);
const DEFAULT_MESSAGE = "Too many tries. Wait a few minutes and try again.";

/** Counts one call for `key` and returns the count in the current window. */
export async function count_hit(key: string, window_ms: number): Promise<number> {
  const [row] = await query<{ count: number }>(
    db,
    sql`INSERT INTO rate_limits (key, count, reset_at)
        VALUES (${key}, 1, now() + make_interval(secs => ${window_ms / 1000}))
        ON CONFLICT (key) DO UPDATE SET
          count = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.count + 1 END,
          reset_at = CASE WHEN rate_limits.reset_at < now() THEN excluded.reset_at ELSE rate_limits.reset_at END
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
 * 429 when `key` already reached `max` in its window, without counting this call. With
 * count_hit on failure only, this limits failed tries (sign-in) and never right ones.
 */
export async function assert_under_limit(key: string, max: number, message = DEFAULT_MESSAGE) {
  const [row] = await query<{ count: number }>(db, sql`SELECT count FROM rate_limits WHERE key = ${key} AND reset_at >= now()`);
  if (row && row.count >= max) throw too_many(message);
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
  await query(db, sql`UPDATE rate_limits SET count = GREATEST(count - 1, 0) WHERE key = ${key} AND reset_at >= now()`);
}
