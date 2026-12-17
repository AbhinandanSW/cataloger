import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireFeed, toFeedSummaries } from "@/server/services/feeds";

/** GET /feeds/:id — Feed details and mapping. */
export async function get_feed({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await requireFeed(user.id, params.id, "viewer");
  const [summary] = await toFeedSummaries([feed]);
  return json(summary);
}
