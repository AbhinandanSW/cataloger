import { defineEndpoint } from "@/server/api/external/endpoint";
import { get_publication_report } from "@/server/api/internal/analytics/report";
import { rangeQuery } from "@/server/services/analytics";

/** GET /api/v1/publications/:id/report */
export const get_publication_report_endpoint = defineEndpoint({
  method: "GET",
  path: "/publications/:id/report",
  tag: "Analytics",
  access: "read",
  summary: "Download the publication report",
  description: "Excel workbook for `from`–`to`: every page with its products and hotspots, and analytics per page and product.",
  query: rangeQuery,
  returns: "An .xlsx file.",
  handler: get_publication_report,
});
