import { define_endpoint } from "@/server/api/external/endpoint";
import { publish_publication } from "@/server/api/internal/publications/publish";

/** POST /api/v1/publications/:id/publish */
export const publish_publication_endpoint = define_endpoint({
  method: "POST",
  path: "/publications/:id/publish",
  tag: "Publications",
  access: "write",
  summary: "Publish the draft",
  description: "Freezes the current draft (pages and hotspots) into a new published version.",
  returns: "The new version.",
  handler: publish_publication,
});
