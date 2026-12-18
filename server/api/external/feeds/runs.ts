import { define_endpoint } from "@/server/api/external/endpoint";
import { list_feed_runs } from "@/server/api/internal/feeds/runs";

/** GET /api/v1/feeds/:id/runs */
export const list_feed_runs_endpoint = define_endpoint({
  method: "GET",
  path: "/feeds/:id/runs",
  tag: "Feeds",
  access: "read",
  summary: "List feed syncs",
  description: "Sync history with counts and errors.",
  returns: "An array of sync runs.",
  handler: list_feed_runs,
});
