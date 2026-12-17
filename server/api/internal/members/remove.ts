import { db } from "@/server/db/client";
import { findMember, m, memberWhere } from "@/server/services/members";
import { requireWorkspaceRole } from "@/server/auth/session";
import { forbidden, noContent, notFound } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** DELETE /workspaces/:ws/members/:userId — Remove a member (admin+), or leave the workspace yourself. */
export async function remove_member({ user, params }: AuthedContext): Promise<Response> {
  const leavingSelf = params.userId === user.id;
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, leavingSelf ? "viewer" : "admin");

  const member = await findMember(workspace.id, params.userId);
  if (!member) throw notFound("Member");
  if (member.role === "owner") throw forbidden("The owner cannot be removed");

  await db.delete(m).where(memberWhere(workspace.id, params.userId));
  return noContent();
}
