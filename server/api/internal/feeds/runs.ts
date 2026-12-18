import { db, schema } from "@/server/db/client";
import { desc, eq } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feed, to_run_summary } from "@/server/services/feeds";

/** GET /feeds/:id/runs — Sync history with counts and errors. */
export async function list_feed_runs({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await require_feed(user.id, params.id, "viewer");
  const rows = await db
    .select()
    .from(schema.feed_sync_runs)
    .where(eq(schema.feed_sync_runs.feedId, feed.id))
    .orderBy(desc(schema.feed_sync_runs.startedAt))
    .limit(30);
  return json(rows.map(to_run_summary));
}
