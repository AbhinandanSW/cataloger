import { define_endpoint } from "@/server/api/external/endpoint";
import { get_publication_progress } from "@/server/api/internal/publications/progress";

/** GET /api/v1/publications/:id/progress */
export const get_publication_progress_endpoint = define_endpoint({
  method: "GET",
  path: "/publications/:id/progress",
  tag: "Publications",
  access: "read",
  summary: "Get conversion progress",
  description: "How far the PDF conversion has got. Poll this after creating a publication.",
  returns: "Processing status and pages done.",
  handler: get_publication_progress,
});
