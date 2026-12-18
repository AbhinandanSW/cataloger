import { define_endpoint } from "@/server/api/external/endpoint";
import { list_publication_versions } from "@/server/api/internal/publications/versions";

/** GET /api/v1/publications/:id/versions */
export const list_publication_versions_endpoint = define_endpoint({
  method: "GET",
  path: "/publications/:id/versions",
  tag: "Publications",
  access: "read",
  summary: "List published versions",
  description: "Every published version, newest first.",
  returns: "An array of versions.",
  handler: list_publication_versions,
});
