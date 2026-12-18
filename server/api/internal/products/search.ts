import { db, schema } from "@/server/db/client";
import { p, search_query, select, to_item } from "@/server/services/products";
import { and, desc, eq, or, type SQL } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { contains_text, json, parse_params } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/products — Search by ?q= (title or SKU) for the products page and the editor's picker. */
export async function search_products({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "viewer");
  const q = parse_params(Object.fromEntries(query), search_query);

  const where: SQL[] = [eq(p.workspaceId, workspace.id)];
  if (q.feed) where.push(eq(p.feedId, q.feed));
  if (q.active !== "all") where.push(eq(p.active, q.active === "active"));
  if (q.q) where.push(or(eq(p.sku, q.q), contains_text(p.sku, q.q), contains_text(p.title, q.q))!);

  const rows = await db
    .select(select)
    .from(p)
    .innerJoin(schema.product_feeds, eq(schema.product_feeds.id, p.feedId))
    .where(and(...where))
    .orderBy(desc(eq(p.sku, q.q ?? "")), p.title) // exact SKU match first
    .limit(q.limit);
  return json(rows.map(to_item));
}
