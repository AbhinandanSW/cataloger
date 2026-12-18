import { db } from "@/server/db/client";
import { p } from "@/server/services/products";
import type { ProductFacets } from "@/types/api";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/products/facets — Categories and brands of the active products, with counts (for Create catalog). */
export async function get_product_facets({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "viewer");
  const active = and(eq(p.workspaceId, workspace.id), eq(p.active, true));
  const [categories, brands, [total]] = await Promise.all([
    db.select({ name: p.category, count: count() }).from(p).where(and(active, isNotNull(p.category))).groupBy(p.category).orderBy(desc(count())).limit(200),
    db.select({ name: p.brand, count: count() }).from(p).where(and(active, isNotNull(p.brand))).groupBy(p.brand).orderBy(desc(count())).limit(200),
    db.select({ n: count() }).from(p).where(active),
  ]);
  const clean = (rows: { name: string | null; count: number }[]) => rows.flatMap((r) => (r.name?.trim() ? [{ name: r.name.trim(), count: r.count }] : []));
  const body: ProductFacets = { total: total?.n ?? 0, categories: clean(categories), brands: clean(brands) };
  return json(body);
}
