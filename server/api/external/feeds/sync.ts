import { define_endpoint } from "@/server/api/external/endpoint";
import { sync_feed } from "@/server/api/internal/feeds/sync";

/** POST /api/v1/feeds/:id/sync */
export const sync_feed_endpoint = define_endpoint({
  method: "POST",
  path: "/feeds/:id/sync",
  tag: "Feeds",
  access: "write",
  summary: "Sync a feed now",
  description: "Queues a sync of the feed.",
  returns: "The queued sync.",
  handler: sync_feed,
});
