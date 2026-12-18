import { db, schema } from "@/server/db/client";
import { daily, e, range, totals } from "@/server/services/analytics";
import type { PublicationAnalytics } from "@/types/api";
import { and, count, countDistinct, desc, eq, gte, inArray, isNotNull, lt } from "drizzle-orm";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication } from "@/server/services/publications";

/** GET /publications/:id/analytics — Views, clicks, top pages and products for ?from=&to=. */
export async function get_publication_analytics({ user, params, query }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "viewer");
  const r = range(query);
  const where = and(eq(e.publicationId, pub.id), gte(e.createdAt, r.from), lt(e.createdAt, r.end))!;

  const [t, d, pages, hotspots, products, devices] = await Promise.all([
    totals(where),
    daily(where, r.from, r.end),
    db
      .select({ page: e.pageNumber, views: count() })
      .from(e)
      .where(and(where, eq(e.type, "page"), isNotNull(e.pageNumber)))
      .groupBy(e.pageNumber)
      .orderBy(desc(count()))
      .limit(10),
    db
      .select({ hotspotId: e.hotspotId, clicks: count() })
      .from(e)
      .where(and(where, eq(e.type, "hotspot"), isNotNull(e.hotspotId)))
      .groupBy(e.hotspotId)
      .orderBy(desc(count()))
      .limit(10),
    db
      .select({ sku: e.sku, clicks: count() })
      .from(e)
      .where(and(where, eq(e.type, "product"), isNotNull(e.sku)))
      .groupBy(e.sku)
      .orderBy(desc(count()))
      .limit(10),
    db
      .select({ device: e.device, sessions: countDistinct(e.sessionId) })
      .from(e)
      .where(where)
      .groupBy(e.device),
  ]);

  // Product titles for the top SKUs (from this workspace's feeds).
  const skus = products.map((p) => p.sku!).filter(Boolean);
  const titles = skus.length
    ? await db
        .select({ sku: schema.products.sku, title: schema.products.title })
        .from(schema.products)
        .where(and(eq(schema.products.workspaceId, pub.workspaceId), inArray(schema.products.sku, skus)))
    : [];
  const title_by_sku = new Map(titles.map((x) => [x.sku, x.title]));

  const body: PublicationAnalytics = {
    ...r.label,
    totals: t,
    daily: d,
    topPages: pages.map((p) => ({ page: p.page!, views: p.views })),
    topHotspots: hotspots.map((h) => ({ hotspotId: h.hotspotId!, clicks: h.clicks })),
    topProducts: products.map((p) => ({ sku: p.sku!, clicks: p.clicks, title: title_by_sku.get(p.sku!) ?? null })),
    devices: devices.map((x) => ({ device: x.device ?? "unknown", sessions: x.sessions })),
  };
  return json(body);
}
