import { db, schema } from "@/server/db/client";
import { desc, eq } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireFeed, toRunSummary } from "@/server/services/feeds";

/** GET /feeds/:id/runs — Sync history with counts and errors. */
export async function list_feed_runs({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await requireFeed(user.id, params.id, "viewer");
  const rows = await db
    .select()
    .from(schema.feedSyncRuns)
    .where(eq(schema.feedSyncRuns.feedId, feed.id))
    .orderBy(desc(schema.feedSyncRuns.startedAt))
    .limit(30);
  return json(rows.map(toRunSummary));
}
