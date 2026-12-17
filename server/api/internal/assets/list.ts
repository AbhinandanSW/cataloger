import { db } from "@/server/db/client";
import { a, toItem } from "@/server/services/assets";
import { listAssetsQuery } from "@/types/api";
import { and, desc, eq } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { containsText, json, parseParams } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/assets — Images and videos, newest first; ?kind=image|video&q=name. */
export async function list_assets({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const q = parseParams(Object.fromEntries(query), listAssetsQuery);
  const rows = await db
    .select()
    .from(a)
    .where(and(eq(a.workspaceId, workspace.id), q.kind ? eq(a.kind, q.kind) : undefined, q.q ? containsText(a.fileName, q.q) : undefined))
    .orderBy(desc(a.createdAt))
    .limit(500);
  return json(rows.map(toItem));
}
