import { define_endpoint } from "@/server/api/external/endpoint";
import { get_workspace_analytics } from "@/server/api/internal/analytics/workspace";
import { range_query } from "@/server/services/analytics";

/** GET /api/v1/workspaces/:ws/analytics */
export const get_workspace_analytics_endpoint = define_endpoint({
  method: "GET",
  path: "/workspaces/:ws/analytics",
  tag: "Analytics",
  access: "read",
  summary: "Get workspace analytics",
  description: "Totals for the workspace and a comparison of its publications.",
  query: range_query,
  returns: "Totals and one row per publication.",
  handler: get_workspace_analytics,
});
