import { summaries } from "@/server/services/api_keys";
import { require_workspace_role } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/api-keys — All keys, newest first (revoked ones included, marked). */
export async function list_api_keys({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "admin");
  return json(await summaries(workspace.id));
}
