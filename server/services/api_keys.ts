import { db, schema } from "@/server/db/client";
import { type ApiKeySummary } from "@/types/api";
import { and, desc, eq } from "drizzle-orm";

/** API keys of a workspace. Managing keys needs admin; keys themselves can never do it. */

export const k = schema.api_keys;

export async function summaries(workspace_id: string, id?: string): Promise<ApiKeySummary[]> {
  const rows = await db
    .select({ key: k, creator: schema.users.name })
    .from(k)
    .leftJoin(schema.users, eq(schema.users.id, k.createdBy))
    .where(and(eq(k.workspaceId, workspace_id), id ? eq(k.id, id) : undefined))
    .orderBy(desc(k.createdAt));
  return rows.map(({ key, creator }) => ({
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    access: key.access,
    createdBy: creator,
    createdAt: key.createdAt.toISOString(),
    lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
    revokedAt: key.revokedAt?.toISOString() ?? null,
  }));
}
