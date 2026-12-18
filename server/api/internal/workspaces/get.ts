import { to_response } from "@/server/services/workspaces";
import { require_workspace_role } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws — Workspace details + caller's role. */
export async function get_workspace({ user, params }: AuthedContext): Promise<Response> {
  const { workspace, role } = await require_workspace_role(user.id, params.ws, "viewer");
  return json(to_response(workspace, role));
}
