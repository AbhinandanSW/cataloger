import { define_endpoint } from "@/server/api/external/endpoint";
import { get_workspace } from "@/server/api/internal/workspaces/get";

/** GET /api/v1/workspaces/:ws */
export const get_workspace_endpoint = define_endpoint({
  method: "GET",
  path: "/workspaces/:ws",
  tag: "Workspaces",
  access: "read",
  summary: "Get the workspace",
  description: "The workspace the API key belongs to, with its settings.",
  returns: "The workspace.",
  handler: get_workspace,
});
