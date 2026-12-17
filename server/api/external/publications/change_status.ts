import { defineEndpoint } from "@/server/api/external/endpoint";
import { change_publication_status } from "@/server/api/internal/publications/change_status";
import { changeStatusBody } from "@/types/api";

/** POST /api/v1/publications/:id/status */
export const change_publication_status_endpoint = defineEndpoint({
  method: "POST",
  path: "/publications/:id/status",
  tag: "Publications",
  access: "write",
  summary: "Change the status",
  description: "Set draft, unlisted, live or archived, now or at a scheduled time. Going unlisted or live for the first time publishes the current draft.",
  body: changeStatusBody,
  returns: "The updated publication.",
  handler: change_publication_status,
});
