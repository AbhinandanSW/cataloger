import { define_endpoint } from "@/server/api/external/endpoint";
import { list_pages } from "@/server/api/internal/pages/list";

/** GET /api/v1/publications/:id/pages */
export const list_pages_endpoint = define_endpoint({
  method: "GET",
  path: "/publications/:id/pages",
  tag: "Pages",
  access: "read",
  summary: "List pages",
  description: "All pages of a publication with image URLs and their hotspots.",
  returns: "An array of pages.",
  handler: list_pages,
});
