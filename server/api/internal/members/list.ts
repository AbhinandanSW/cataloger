import { load_members } from "@/server/services/members";
import { require_workspace_role } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/members — Members and roles. */
export async function list_members({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "viewer");
  return json(await load_members(workspace.id));
}
