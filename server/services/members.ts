import { db, schema } from "@/server/db/client";
import { type MemberResponse } from "@/types/api";
import { and, asc, eq } from "drizzle-orm";

export const m = schema.workspaceMembers;

export const memberWhere = (workspaceId: string, userId: string) => and(eq(m.workspaceId, workspaceId), eq(m.userId, userId));

/** Members joined with their user, in API shape. Pass a userId for one member. */
export async function loadMembers(workspaceId: string, userId?: string): Promise<MemberResponse[]> {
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

export async function findMember(workspaceId: string, userId: string) {
  const [row] = await db.select().from(m).where(memberWhere(workspaceId, userId));
  return row;
}
