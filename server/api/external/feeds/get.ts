import { define_endpoint } from "@/server/api/external/endpoint";
import { get_feed } from "@/server/api/internal/feeds/get";

/** GET /api/v1/feeds/:id */
export const get_feed_endpoint = define_endpoint({
  method: "GET",
  path: "/feeds/:id",
  tag: "Feeds",
  access: "read",
  summary: "Get a feed",
  description: "One feed with its field mapping.",
  returns: "The feed.",
  handler: get_feed,
});
