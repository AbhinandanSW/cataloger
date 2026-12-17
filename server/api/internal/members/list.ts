import { loadMembers } from "@/server/services/members";
import { requireWorkspaceRole } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/members — Members and roles. */
export async function list_members({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  return json(await loadMembers(workspace.id));
}
