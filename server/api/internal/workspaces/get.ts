import { toResponse } from "@/server/services/workspaces";
import { requireWorkspaceRole } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws — Workspace details + caller's role. */
export async function get_workspace({ user, params }: AuthedContext): Promise<Response> {
  const { workspace, role } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  return json(toResponse(workspace, role));
}
