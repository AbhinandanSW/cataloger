import { db } from "@/server/db/client";
import { find_member, m, member_where } from "@/server/services/members";
import { require_workspace_role } from "@/server/auth/session";
import { forbidden, no_content, not_found } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** DELETE /workspaces/:ws/members/:userId — Remove a member (admin+), or leave the workspace yourself. */
export async function remove_member({ user, params }: AuthedContext): Promise<Response> {
  const leaving_self = params.userId === user.id;
  const { workspace } = await require_workspace_role(user.id, params.ws, leaving_self ? "viewer" : "admin");

  const member = await find_member(workspace.id, params.userId);
  if (!member) throw not_found("Member");
  if (member.role === "owner") throw forbidden("The owner cannot be removed");

  await db.delete(m).where(member_where(workspace.id, params.userId));
  return no_content();
}
