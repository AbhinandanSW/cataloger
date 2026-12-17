import { listUserWorkspaces } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces — Workspaces the user is a member of. */
export async function list_workspaces({ user }: AuthedContext): Promise<Response> {
  return json(await listUserWorkspaces(user.id));
}
