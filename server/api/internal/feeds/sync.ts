import { enqueueJob } from "@/server/services/jobs";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireFeed, toFeedSummaries } from "@/server/services/feeds";
import { requireFeature, workspacePlanById } from "@/server/services/plan";

/** POST /feeds/:id/sync — Queue a sync now. */
export async function sync_feed({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await requireFeed(user.id, params.id, "editor");
  requireFeature(await workspacePlanById(feed.workspaceId), "products");
  const [summary] = await toFeedSummaries([feed]);
  if (!summary.syncing) await enqueueJob("feed.sync", { feedId: feed.id });
  return json({ ...summary, syncing: true }, { status: 202 });
}
