import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feed, to_feed_summaries } from "@/server/services/feeds";

/** GET /feeds/:id — Feed details and mapping. */
export async function get_feed({ user, params }: AuthedContext): Promise<Response> {
  const { feed } = await require_feed(user.id, params.id, "viewer");
  const [summary] = await to_feed_summaries([feed]);
  return json(summary);
}
