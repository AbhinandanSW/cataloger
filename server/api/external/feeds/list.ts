import { define_endpoint } from "@/server/api/external/endpoint";
import { list_feeds } from "@/server/api/internal/feeds/list";

/** GET /api/v1/workspaces/:ws/feeds */
export const list_feeds_endpoint = define_endpoint({
  method: "GET",
  path: "/workspaces/:ws/feeds",
  tag: "Feeds",
  access: "read",
  summary: "List product feeds",
  description: "Product feeds with the status of their last sync.",
  returns: "An array of feeds.",
  handler: list_feeds,
});
