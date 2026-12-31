import { sql } from "drizzle-orm";
import { query } from "@/server/db/client";
import { json } from "@/server/http/responses";

/** GET /health — 200 when the app and its database answer, else 503. Says nothing else: anyone may call it. */
export async function check_health(): Promise<Response> {
  try {
    await query(sql`SELECT 1 FROM jobs LIMIT 1`);
    return json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[health]", err);
    return json({ ok: false }, { status: 503 });
  }
}
