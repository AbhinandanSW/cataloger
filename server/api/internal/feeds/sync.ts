import { enqueue_job } from "@/server/services/jobs";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feed, to_feed_summaries } from "@/server/services/feeds";

/** POST /feeds/:id/sync — Queue a sync now. */
export async function sync_feed({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await require_feed(user.id, params.id, "editor");
  const [summary] = await to_feed_summaries([feed]);
  if (!summary.syncing) await enqueue_job("feed.sync", { feedId: feed.id }, { workspaceId: feed.workspaceId });
  return json({ ...summary, syncing: true }, { status: 202 });
}
