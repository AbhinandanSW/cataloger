import { db, schema } from "@/server/db/client";
import type { AnalyticsTotals } from "@/types/api";
import { countDistinct, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { parse_params } from "@/server/http/responses";

export const e = schema.analytics_events;

export const DAY = 86_400_000;

export const range_query = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive), default: the last 30 days. */
export function range(query: URLSearchParams) {
  const q = parse_params(Object.fromEntries(query), range_query);
  const to = q.to ? new Date(`${q.to}T00:00:00Z`) : new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const asked = q.from ? new Date(`${q.from}T00:00:00Z`) : new Date(to.getTime() - 29 * DAY);
  const from = new Date(Math.max(asked.getTime(), to.getTime() - 365 * DAY)); // at most a year of daily rows
  const end = new Date(to.getTime() + DAY); // exclusive
  return { from, to, end, label: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) } };
}

// Days in UTC, as YYYY-MM-DD.
export const day = sql<string>`to_char(${e.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;

/** One query for all the headline numbers. */
export async function totals(where: SQL): Promise<AnalyticsTotals> {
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
export async function daily(where: SQL, from: Date, end: Date) {
  const rows = await db
    .select({
      date: day,
      views: sql<number>`sum(case when ${e.type} = 'view' then 1 else 0 end)`,
      clicks: sql<number>`sum(case when ${e.type} = 'hotspot' then 1 else 0 end)`,
    })
    .from(e)
    .where(where)
    .groupBy(day);
  const by_date = new Map(rows.map((r) => [r.date, r]));
  const out: { date: string; views: number; clicks: number }[] = [];
  for (let t = from.getTime(); t < end.getTime(); t += DAY) {
    const d = new Date(t).toISOString().slice(0, 10);
    const r = by_date.get(d);
    out.push({ date: d, views: Number(r?.views ?? 0), clicks: Number(r?.clicks ?? 0) });
  }
  return out;
}
