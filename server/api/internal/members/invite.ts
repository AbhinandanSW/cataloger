import { db, schema } from "@/server/db/client";
import { findMember, loadMembers, m } from "@/server/services/members";
import { inviteMemberBody } from "@/types/api";
import { eq } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { HttpError, conflict, created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireRoom } from "@/server/services/plan";

/**
 * POST /workspaces/:ws/members — Add a member by email (admin+).
 * Local-first: the person must already have an account (no invite emails yet).
 */
export async function invite_member({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "admin");
  const body = await parseBody(req, inviteMemberBody);

  const [invitee] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, body.email));
  if (!invitee) throw new HttpError(404, "user_not_found", "No account uses this email. Ask them to sign up first.");
  if (await findMember(workspace.id, invitee.id)) throw conflict("This person is already a member");
  await requireRoom(workspace, "members");

  await db.insert(m).values({ workspaceId: workspace.id, userId: invitee.id, role: body.role });
  return created((await loadMembers(workspace.id, invitee.id))[0]);
}
