import { db } from "@/server/db/client";
import { a, to_item } from "@/server/services/assets";
import { list_assets_query } from "@/types/api";
import { and, desc, eq } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { contains_text, json, parse_params } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/assets — Images and videos, newest first; ?kind=image|video&q=name. */
export async function list_assets({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "viewer");
  const q = parse_params(Object.fromEntries(query), list_assets_query);
  const rows = await db
    .select()
    .from(a)
    .where(and(eq(a.workspaceId, workspace.id), q.kind ? eq(a.kind, q.kind) : undefined, q.q ? contains_text(a.fileName, q.q) : undefined))
    .orderBy(desc(a.createdAt))
    .limit(500);
  return json(rows.map(to_item));
}
