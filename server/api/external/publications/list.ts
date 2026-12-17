import { defineEndpoint } from "@/server/api/external/endpoint";
import { list_publications } from "@/server/api/internal/publications/list";
import { listPublicationsQuery } from "@/types/api";

/** GET /api/v1/workspaces/:ws/publications */
export const list_publications_endpoint = defineEndpoint({
  method: "GET",
  path: "/workspaces/:ws/publications",
  tag: "Publications",
  access: "read",
  summary: "List publications",
  description: "Filter with `folder`, `status` and `q` (name search). Archived publications are only returned when `status=archived`.",
  query: listPublicationsQuery,
  returns: "An array of publications.",
  handler: list_publications,
});
