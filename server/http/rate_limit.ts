import { HttpError } from "./responses";

/**
 * In-memory brake for public endpoints (password tries, checkout codes): at most `max` calls
 * per key in `windowMs`. Per server instance, which is enough to slow down guessing.
 */
const hits = new Map<string, { count: number; resetAt: number }>();

export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

export function rateLimit(key: string, max: number, windowMs: number, message = "Too many tries. Wait a few minutes and try again.") {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
    return;
  }
  entry.count++;
  if (entry.count > max) throw new HttpError(429, "too_many_attempts", message);
}
