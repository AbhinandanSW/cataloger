import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { inviteMemberBody, updateMemberBody, type MemberResponse } from "@/types/api";
import { requireWorkspaceRole } from "../_lib/auth";
import { HttpError, conflict, created, forbidden, json, noContent, notFound, parseBody } from "../_lib/http";
import { requireRoom } from "../_lib/plan";
import type { AuthedContext } from "../_lib/router";

const m = schema.workspaceMembers;

const memberWhere = (workspaceId: string, userId: string) => and(eq(m.workspaceId, workspaceId), eq(m.userId, userId));

/** Members joined with their user, in API shape. Pass a userId for one member. */
async function loadMembers(workspaceId: string, userId?: string): Promise<MemberResponse[]> {
  const rows = await db
    .select({
      userId: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      role: m.role,
      joinedAt: m.createdAt,
    })
    .from(m)
    .innerJoin(schema.users, eq(schema.users.id, m.userId))
    .where(userId ? memberWhere(workspaceId, userId) : eq(m.workspaceId, workspaceId))
    .orderBy(asc(schema.users.name));
  return rows.map((r) => ({ ...r, joinedAt: r.joinedAt.toISOString() }));
}

async function findMember(workspaceId: string, userId: string) {
  const [row] = await db.select().from(m).where(memberWhere(workspaceId, userId));
  return row;
}

/** GET /workspaces/:ws/members — Members and roles. */
export async function list({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  return json(await loadMembers(workspace.id));
}

/**
 * POST /workspaces/:ws/members — Add a member by email (admin+).
 * Local-first: the person must already have an account (no invite emails yet).
 */
export async function invite({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "admin");
  const body = await parseBody(req, inviteMemberBody);

  const [invitee] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, body.email));
  if (!invitee) throw new HttpError(404, "user_not_found", "No account uses this email. Ask them to sign up first.");
  if (await findMember(workspace.id, invitee.id)) throw conflict("This person is already a member");
  await requireRoom(workspace, "members");

  await db.insert(m).values({ workspaceId: workspace.id, userId: invitee.id, role: body.role });
  return created((await loadMembers(workspace.id, invitee.id))[0]);
}

/** PATCH /workspaces/:ws/members/:userId — Change a member's role (admin+). */
export async function updateRole({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "admin");
  const body = await parseBody(req, updateMemberBody);

  const member = await findMember(workspace.id, params.userId);
  if (!member) throw notFound("Member");
  if (member.role === "owner") throw forbidden("The owner's role cannot be changed");

  await db.update(m).set({ role: body.role }).where(memberWhere(workspace.id, params.userId));
  return json((await loadMembers(workspace.id, params.userId))[0]);
}

/** DELETE /workspaces/:ws/members/:userId — Remove a member (admin+), or leave the workspace yourself. */
export async function remove({ user, params }: AuthedContext): Promise<Response> {
  const leavingSelf = params.userId === user.id;
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, leavingSelf ? "viewer" : "admin");

  const member = await findMember(workspace.id, params.userId);
  if (!member) throw notFound("Member");
  if (member.role === "owner") throw forbidden("The owner cannot be removed");

  await db.delete(m).where(memberWhere(workspace.id, params.userId));
  return noContent();
}
