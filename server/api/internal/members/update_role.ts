import { db } from "@/server/db/client";
import { findMember, loadMembers, m, memberWhere } from "@/server/services/members";
import { updateMemberBody } from "@/types/api";
import { requireWorkspaceRole } from "@/server/auth/session";
import { forbidden, json, notFound, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PATCH /workspaces/:ws/members/:userId — Change a member's role (admin+). */
export async function update_member_role({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "admin");
  const body = await parseBody(req, updateMemberBody);

  const member = await findMember(workspace.id, params.userId);
  if (!member) throw notFound("Member");
  if (member.role === "owner") throw forbidden("The owner's role cannot be changed");

  await db.update(m).set({ role: body.role }).where(memberWhere(workspace.id, params.userId));
  return json((await loadMembers(workspace.id, params.userId))[0]);
}
