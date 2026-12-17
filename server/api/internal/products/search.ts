import { db, schema } from "@/server/db/client";
import { p, searchQuery, select, toItem } from "@/server/services/products";
import { and, desc, eq, or, type SQL } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { containsText, json, parseParams } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/products — Search by ?q= (title or SKU) for the products page and the editor's picker. */
export async function search_products({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "viewer");
  const q = parseParams(Object.fromEntries(query), searchQuery);

  const where: SQL[] = [eq(p.workspaceId, workspace.id)];
  if (q.feed) where.push(eq(p.feedId, q.feed));
  if (q.active !== "all") where.push(eq(p.active, q.active === "active"));
  if (q.q) where.push(or(eq(p.sku, q.q), containsText(p.sku, q.q), containsText(p.title, q.q))!);

  const rows = await db
    .select(select)
    .from(p)
    .innerJoin(schema.productFeeds, eq(schema.productFeeds.id, p.feedId))
    .where(and(...where))
    .orderBy(desc(eq(p.sku, q.q ?? "")), p.title) // exact SKU match first
    .limit(q.limit);
  return json(rows.map(toItem));
}
