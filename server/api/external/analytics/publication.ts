import { defineEndpoint } from "@/server/api/external/endpoint";
import { get_publication_analytics } from "@/server/api/internal/analytics/publication";
import { rangeQuery } from "@/server/services/analytics";

/** GET /api/v1/publications/:id/analytics */
export const get_publication_analytics_endpoint = defineEndpoint({
  method: "GET",
  path: "/publications/:id/analytics",
  tag: "Analytics",
  access: "read",
  summary: "Get publication analytics",
  description: "Views, clicks, top pages and products between `from` and `to` (YYYY-MM-DD, default: last 30 days).",
  query: rangeQuery,
  returns: "Totals, daily series and top lists.",
  handler: get_publication_analytics,
});
