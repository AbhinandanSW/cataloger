import { db, schema } from "@/server/db/client";
import { daily, e, range, totals } from "@/server/services/analytics";
import type { AnalyticsTotals, WorkspaceAnalytics } from "@/types/api";
import { and, countDistinct, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";

/** GET /workspaces/:ws/analytics — Totals and a per-publication comparison. */
export async function get_workspace_analytics({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace: w } = await require_workspace_role(user.id, params.ws, "viewer");
  const r = range(query);
  const pubs = await db
    .select({ id: schema.publications.id, name: schema.publications.name, status: schema.publications.status })
    .from(schema.publications)
    .where(eq(schema.publications.workspaceId, w.id));
  const ids = pubs.map((p) => p.id);
  const empty: AnalyticsTotals = { views: 0, visitors: 0, pageViews: 0, hotspotClicks: 0, productClicks: 0, shopClicks: 0 };

  if (ids.length === 0) {
    const body: WorkspaceAnalytics = { ...r.label, totals: empty, daily: await daily(sql`false`, r.from, r.end), publications: [] };
    return json(body);
  }

  const where = and(inArray(e.publicationId, ids), gte(e.createdAt, r.from), lt(e.createdAt, r.end))!;
  const [t, d, per_pub] = await Promise.all([
    totals(where),
    daily(where, r.from, r.end),
    db
      .select({
        id: e.publicationId,
        views: sql<number>`sum(case when ${e.type} = 'view' then 1 else 0 end)`,
        visitors: countDistinct(e.sessionId),
        pageViews: sql<number>`sum(case when ${e.type} = 'page' then 1 else 0 end)`,
        hotspotClicks: sql<number>`sum(case when ${e.type} = 'hotspot' then 1 else 0 end)`,
        productClicks: sql<number>`sum(case when ${e.type} = 'product' then 1 else 0 end)`,
        shopClicks: sql<number>`sum(case when ${e.type} = 'cta' then 1 else 0 end)`,
      })
      .from(e)
      .where(where)
      .groupBy(e.publicationId),
  ]);
  const by_id = new Map(per_pub.map((x) => [x.id, x]));

  const body: WorkspaceAnalytics = {
    ...r.label,
    totals: t,
    daily: d,
    publications: pubs
      .map((p) => {
        const x = by_id.get(p.id);
        return {
          ...p,
          views: Number(x?.views ?? 0),
          visitors: Number(x?.visitors ?? 0),
          pageViews: Number(x?.pageViews ?? 0),
          hotspotClicks: Number(x?.hotspotClicks ?? 0),
          productClicks: Number(x?.productClicks ?? 0),
          shopClicks: Number(x?.shopClicks ?? 0),
        };
      })
      .sort((a, b) => b.views - a.views),
  };
  return json(body);
}
