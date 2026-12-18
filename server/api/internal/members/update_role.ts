import { db } from "@/server/db/client";
import { find_member, load_members, m, member_where } from "@/server/services/members";
import { update_member_body } from "@/types/api";
import { require_workspace_role } from "@/server/auth/session";
import { forbidden, json, not_found, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** PATCH /workspaces/:ws/members/:userId — Change a member's role (admin+). */
export async function update_member_role({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "admin");
  const body = await parse_body(req, update_member_body);

  const member = await find_member(workspace.id, params.userId);
  if (!member) throw not_found("Member");
  if (member.role === "owner") throw forbidden("The owner's role cannot be changed");

  await db.update(m).set({ role: body.role }).where(member_where(workspace.id, params.userId));
  return json((await load_members(workspace.id, params.userId))[0]);
}
