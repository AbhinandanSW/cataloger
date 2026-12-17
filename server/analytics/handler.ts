import { and, count, countDistinct, desc, eq, gte, inArray, isNotNull, lt, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db/client";
import type { AnalyticsTotals, PublicationAnalytics, WorkspaceAnalytics } from "@/types/api";
import { requireWorkspaceRole } from "../_lib/auth";
import { json, parseParams } from "../_lib/http";
import { requirePublication } from "../_lib/publications";
import type { AuthedContext } from "../_lib/router";
import { collectReport, reportSheets } from "../services/publicationReport";
import { buildXlsx } from "../services/xlsx";
import { BRAND } from "@/utils/brand";

const e = schema.analyticsEvents;
const DAY = 86_400_000;

const rangeQuery = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive), default: the last 30 days. */
export function range(query: URLSearchParams) {
  const q = parseParams(Object.fromEntries(query), rangeQuery);
  const to = q.to ? new Date(`${q.to}T00:00:00Z`) : new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const asked = q.from ? new Date(`${q.from}T00:00:00Z`) : new Date(to.getTime() - 29 * DAY);
  const from = new Date(Math.max(asked.getTime(), to.getTime() - 365 * DAY)); // at most a year of daily rows
  const end = new Date(to.getTime() + DAY); // exclusive
  return { from, to, end, label: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) } };
}

// Days in UTC, as YYYY-MM-DD.
const day = sql<string>`to_char(${e.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;

/** One query for all the headline numbers. */
async function totals(where: SQL): Promise<AnalyticsTotals> {
  const [r] = await db
    .select({
      views: sql<number>`sum(case when ${e.type} = 'view' then 1 else 0 end)`,
      visitors: countDistinct(e.sessionId),
      pageViews: sql<number>`sum(case when ${e.type} = 'page' then 1 else 0 end)`,
      hotspotClicks: sql<number>`sum(case when ${e.type} = 'hotspot' then 1 else 0 end)`,
      productClicks: sql<number>`sum(case when ${e.type} = 'product' then 1 else 0 end)`,
      shopClicks: sql<number>`sum(case when ${e.type} = 'cta' then 1 else 0 end)`,
    })
    .from(e)
    .where(where);
  return {
    views: Number(r?.views ?? 0),
    visitors: Number(r?.visitors ?? 0),
    pageViews: Number(r?.pageViews ?? 0),
    hotspotClicks: Number(r?.hotspotClicks ?? 0),
    productClicks: Number(r?.productClicks ?? 0),
    shopClicks: Number(r?.shopClicks ?? 0),
  };
}

/** Views and hotspot clicks per day, with empty days filled in. */
async function daily(where: SQL, from: Date, end: Date) {
  const rows = await db
    .select({
      date: day,
      views: sql<number>`sum(case when ${e.type} = 'view' then 1 else 0 end)`,
      clicks: sql<number>`sum(case when ${e.type} = 'hotspot' then 1 else 0 end)`,
    })
    .from(e)
    .where(where)
    .groupBy(day);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const out: { date: string; views: number; clicks: number }[] = [];
  for (let t = from.getTime(); t < end.getTime(); t += DAY) {
    const d = new Date(t).toISOString().slice(0, 10);
    const r = byDate.get(d);
    out.push({ date: d, views: Number(r?.views ?? 0), clicks: Number(r?.clicks ?? 0) });
  }
  return out;
}

/** GET /publications/:id/analytics — Views, clicks, top pages and products for ?from=&to=. */
export async function publication({ user, params, query }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "viewer");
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
  const titleBySku = new Map(titles.map((x) => [x.sku, x.title]));

  const body: PublicationAnalytics = {
    ...r.label,
    totals: t,
    daily: d,
    topPages: pages.map((p) => ({ page: p.page!, views: p.views })),
    topHotspots: hotspots.map((h) => ({ hotspotId: h.hotspotId!, clicks: h.clicks })),
    topProducts: products.map((p) => ({ sku: p.sku!, clicks: p.clicks, title: titleBySku.get(p.sku!) ?? null })),
    devices: devices.map((x) => ({ device: x.device ?? "unknown", sessions: x.sessions })),
  };
  return json(body);
}

/** GET /workspaces/:ws/analytics — Totals and a per-publication comparison. */
export async function workspace({ user, params, query }: AuthedContext): Promise<Response> {
  const { workspace: w } = await requireWorkspaceRole(user.id, params.ws, "viewer");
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
  const [t, d, perPub] = await Promise.all([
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
  const byId = new Map(perPub.map((x) => [x.id, x]));

  const body: WorkspaceAnalytics = {
    ...r.label,
    totals: t,
    daily: d,
    publications: pubs
      .map((p) => {
        const x = byId.get(p.id);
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

/**
 * GET /publications/:id/report — Excel workbook for ?from=&to=: every page with its products,
 * the product data, hotspots, and analytics per page, product and table-of-contents section.
 */
export async function report({ user, params, query }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "viewer");
  const r = range(query);
  const data = await collectReport(pub, workspace, r);
  const file = buildXlsx(reportSheets(data), { title: `${pub.name} report`, creator: BRAND.name });
  const name = `${pub.slug}-report-${r.label.from}-to-${r.label.to}.xlsx`;
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
