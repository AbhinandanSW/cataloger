import { define_endpoint } from "@/server/api/external/endpoint";
import { get_publication } from "@/server/api/internal/publications/get";

/** GET /api/v1/publications/:id */
export const get_publication_endpoint = define_endpoint({
  method: "GET",
  path: "/publications/:id",
  tag: "Publications",
  access: "read",
  summary: "Get a publication",
  description: "Details of one publication, including its status and page count.",
  returns: "The publication.",
  handler: get_publication,
});
