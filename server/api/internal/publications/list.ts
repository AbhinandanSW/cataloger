import { db, schema } from "@/server/db/client";
import { p } from "@/server/services/publications";
import {
    listPublicationsQuery,
    type PublicationListResponse,
} from "@/types/api";
import { and, count, desc, eq, isNull, ne, type SQL } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { containsText, json, parseParams } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { toSummary } from "@/server/services/publications";

/** GET /workspaces/:ws/publications — List with ?folder=&status=&q=. Archived only when asked for. */
export async function list_publications({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const q = parseParams(Object.fromEntries(query), listPublicationsQuery);

  // Scope (workspace, folder, search) is shared by the list and the per-status counts.
  const scope: SQL[] = [eq(p.workspaceId, workspace.id)];
  if (q.folder === "none") scope.push(isNull(p.folderId));
  else if (q.folder) scope.push(eq(p.folderId, q.folder));
  if (q.q) scope.push(containsText(p.name, q.q));
  const where = [...scope, q.status ? eq(p.status, q.status) : ne(p.status, "archived")];

  const rows = await db
    .select({ pub: p, cover: schema.publicationPages.imageKeys })
    .from(p)
    .leftJoin(
      schema.publicationPages,
      and(eq(schema.publicationPages.publicationId, p.id), eq(schema.publicationPages.pageNumber, 1)),
    )
    .where(and(...where))
    .orderBy(desc(p.updatedAt))
    .limit(500);

  const countRows = await db
    .select({ status: p.status, n: count() })
    .from(p)
    .where(and(...scope))
    .groupBy(p.status);
  const counts = { draft: 0, unlisted: 0, live: 0, archived: 0 };
  for (const c of countRows) counts[c.status] = c.n;

  const body: PublicationListResponse = { items: rows.map((r) => toSummary(r.pub, r.cover)), nextCursor: null, counts };
  return json(body);
}
