import { db, schema } from "@/server/db/client";
import { type MemberResponse } from "@/types/api";
import { and, asc, eq } from "drizzle-orm";

export const m = schema.workspace_members;

export const member_where = (workspace_id: string, user_id: string) => and(eq(m.workspaceId, workspace_id), eq(m.userId, user_id));

/** Members joined with their user, in API shape. Pass a userId for one member. */
export async function load_members(workspace_id: string, user_id?: string): Promise<MemberResponse[]> {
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
    .where(user_id ? member_where(workspace_id, user_id) : eq(m.workspaceId, workspace_id))
    .orderBy(asc(schema.users.name));
  return rows.map((r) => ({ ...r, joinedAt: r.joinedAt.toISOString() }));
}

export async function find_member(workspace_id: string, user_id: string) {
  const [row] = await db.select().from(m).where(member_where(workspace_id, user_id));
  return row;
}
