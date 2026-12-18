import { db, schema } from "@/server/db/client";
import { find_member, load_members, m } from "@/server/services/members";
import { invite_member_body } from "@/types/api";
import { eq } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { HttpError, conflict, created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_room } from "@/server/services/plan";

/**
 * POST /workspaces/:ws/members — Add a member by email (admin+).
 * Local-first: the person must already have an account (no invite emails yet).
 */
export async function invite_member({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "admin");
  const body = await parse_body(req, invite_member_body);

  const [invitee] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, body.email));
  if (!invitee) throw new HttpError(404, "user_not_found", "No account uses this email. Ask them to sign up first.");
  if (await find_member(workspace.id, invitee.id)) throw conflict("This person is already a member");
  await require_room(workspace, "members");

  await db.insert(m).values({ workspaceId: workspace.id, userId: invitee.id, role: body.role });
  return created((await load_members(workspace.id, invitee.id))[0]);
}
