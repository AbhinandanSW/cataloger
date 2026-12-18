import { define_endpoint } from "@/server/api/external/endpoint";
import { get_publication_report } from "@/server/api/internal/analytics/report";
import { range_query } from "@/server/services/analytics";

/** GET /api/v1/publications/:id/report */
export const get_publication_report_endpoint = define_endpoint({
  method: "GET",
  path: "/publications/:id/report",
  tag: "Analytics",
  access: "read",
  summary: "Download the publication report",
  description: "Excel workbook for `from`–`to`: every page with its products and hotspots, and analytics per page and product.",
  query: range_query,
  returns: "An .xlsx file.",
  handler: get_publication_report,
});
