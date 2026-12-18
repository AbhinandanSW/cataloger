import { and, count, countDistinct, eq, gte, inArray, isNotNull, lt, ne, sql } from "drizzle-orm";
import { db, query, schema } from "@/server/db/client";
import type { Hotspot, PageOverlays, TocEntry } from "@/types/overlay";
import { ACTION_LABELS } from "@/common/hotspots";
import { BRAND } from "@/common/brand";
import { app_url } from "./seo";
import type { Cell, Sheet } from "./xlsx";

/**
 * The publication report: every page with the products on it, the product data from the feed,
 * and reader analytics tied to pages, hotspots, products and table-of-contents sections, plus
 * orders placed from the flipbook. collectReport() reads it all; reportSheets() lays it out
 * as Excel sheets. Pages and hotspots are the current draft (what the editor shows). SERVER ONLY.
 */

type Pub = typeof schema.publications.$inferSelect;
type Workspace = typeof schema.workspaces.$inferSelect;
type Product = typeof schema.products.$inferSelect & { currency: string };

export type ReportRange = { from: Date; end: Date; label: { from: string; to: string } };

type Counts = { pageViews: number; readers: number; hotspotClicks: number; productOpens: number; shopClicks: number };

export type Section = TocEntry & { lastPage: number; path: string };

export type ReportData = Awaited<ReturnType<typeof collect_report>>;

const e = schema.analytics_events;
const zero = (): Counts => ({ pageViews: 0, readers: 0, hotspotClicks: 0, productOpens: 0, shopClicks: 0 });

/**
 * Sections from the table of contents, each with its last page: the page before the next
 * entry at the same or a higher level (chapter > section > subsection), else the last page.
 */
export function toc_sections(toc: TocEntry[], page_count: number): Section[] {
  const sorted = [...toc].sort((a, b) => a.page - b.page || a.level - b.level);
  const trail: string[] = [];
  return sorted.map((s, i) => {
    const next = sorted.slice(i + 1).find((n) => n.level <= s.level && n.page > s.page);
    trail.length = s.level;
    trail[s.level] = s.title;
    return {
      ...s,
      lastPage: Math.max(s.page, Math.min(page_count, (next?.page ?? page_count + 1) - 1)),
      path: trail.filter(Boolean).join(" › "),
    };
  });
}

/** The deepest section a page belongs to, as "Chapter › Section" ("" when none). */
export function section_of(sections: Section[], page: number): string {
  let best: Section | undefined;
  for (const s of sections) if (s.page <= page && page <= s.lastPage && (!best || s.level >= best.level)) best = s;
  return best?.path ?? "";
}

/** What a hotspot does, in words, for the Hotspots sheet. */
export function hotspot_target(h: Hotspot): string {
  const a = h.action;
  switch (a.type) {
    case "product":
      return a.skus.join(", ");
    case "link":
    case "external":
      return a.url;
    case "page":
      return `Page ${a.page}`;
    case "video":
      return a.url ?? (a.assetId ? "Uploaded video" : "");
    case "image":
      return a.alt || "Image";
    case "slideshow":
      return `${a.assetIds.length} images`;
    case "custom":
      return a.key;
  }
}

export async function collect_report(pub: Pub, workspace: Workspace, range: ReportRange) {
  const in_range = and(eq(e.publicationId, pub.id), gte(e.createdAt, range.from), lt(e.createdAt, range.end))!;

  const pages = await db
    .select({ pageNumber: schema.publication_pages.pageNumber, overlays: schema.publication_pages.overlays })
    .from(schema.publication_pages)
    .where(eq(schema.publication_pages.publicationId, pub.id))
    .orderBy(schema.publication_pages.pageNumber);
  const page_count = pages.length || pub.pageCount;
  const sections = toc_sections(pub.toc ?? [], page_count);

  // Products on the pages, from this workspace's feeds (the first match per SKU, active ones first).
  const skus = [...new Set(pages.flatMap((p) => skus_of(p.overlays)))];
  const product_rows = skus.length
    ? await db
        .select({ product: schema.products, currency: schema.product_feeds.currency })
        .from(schema.products)
        .innerJoin(schema.product_feeds, eq(schema.product_feeds.id, schema.products.feedId))
        .where(and(eq(schema.products.workspaceId, pub.workspaceId), inArray(schema.products.sku, skus)))
    : [];
  const products = new Map<string, Product>();
  for (const r of product_rows.sort((a, b) => Number(b.product.active) - Number(a.product.active)))
    if (!products.has(r.product.sku)) products.set(r.product.sku, { ...r.product, currency: r.currency });

  const section_values = sections.length
    ? sql.join(
        sections.map((s, i) => sql`(${i}, ${s.page}::int, ${s.lastPage}::int)`),
        sql`, `,
      )
    : null;

  const [totals, per_page, per_hotspot, per_page_sku, daily, per_section, order_rows] = await Promise.all([
    db
      .select({
        views: sql<number>`sum(case when ${e.type} = 'view' then 1 else 0 end)`,
        readers: countDistinct(e.sessionId),
        pageViews: sql<number>`sum(case when ${e.type} = 'page' then 1 else 0 end)`,
        hotspotClicks: sql<number>`sum(case when ${e.type} = 'hotspot' then 1 else 0 end)`,
        productOpens: sql<number>`sum(case when ${e.type} = 'product' then 1 else 0 end)`,
        shopClicks: sql<number>`sum(case when ${e.type} = 'cta' then 1 else 0 end)`,
      })
      .from(e)
      .where(in_range),
    db
      .select({
        page: e.pageNumber,
        pageViews: sql<number>`sum(case when ${e.type} = 'page' then 1 else 0 end)`,
        readers: sql<number>`count(distinct case when ${e.type} = 'page' then ${e.sessionId} end)`,
        hotspotClicks: sql<number>`sum(case when ${e.type} = 'hotspot' then 1 else 0 end)`,
        productOpens: sql<number>`sum(case when ${e.type} = 'product' then 1 else 0 end)`,
        shopClicks: sql<number>`sum(case when ${e.type} = 'cta' then 1 else 0 end)`,
      })
      .from(e)
      .where(and(in_range, isNotNull(e.pageNumber)))
      .groupBy(e.pageNumber),
    db
      .select({ hotspotId: e.hotspotId, clicks: count() })
      .from(e)
      .where(and(in_range, eq(e.type, "hotspot"), isNotNull(e.hotspotId)))
      .groupBy(e.hotspotId),
    db
      .select({ page: e.pageNumber, sku: e.sku, type: e.type, n: count() })
      .from(e)
      .where(and(in_range, isNotNull(e.sku)))
      .groupBy(e.pageNumber, e.sku, e.type),
    db
      .select({
        date: sql<string>`to_char(${e.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        views: sql<number>`sum(case when ${e.type} = 'view' then 1 else 0 end)`,
        readers: countDistinct(e.sessionId),
        pageViews: sql<number>`sum(case when ${e.type} = 'page' then 1 else 0 end)`,
        hotspotClicks: sql<number>`sum(case when ${e.type} = 'hotspot' then 1 else 0 end)`,
        productOpens: sql<number>`sum(case when ${e.type} = 'product' then 1 else 0 end)`,
        shopClicks: sql<number>`sum(case when ${e.type} = 'cta' then 1 else 0 end)`,
      })
      .from(e)
      .where(in_range)
      .groupBy(sql`1`),
    // Readers per section: distinct sessions that saw any page in it.
    section_values
      ? query<{ idx: number; readers: number }>(db, sql`
          select s.idx, count(distinct ${e.sessionId}) as readers
          from (values ${section_values}) as s(idx, first_page, last_page)
          join ${e} on ${e.pageNumber} between s.first_page and s.last_page
          where ${in_range} and ${e.type} = 'page'
          group by s.idx`)
      : Promise.resolve([] as { idx: number; readers: number }[]),
    db
      .select({ number: schema.orders.number, items: schema.orders.items, currency: schema.orders.currency, total: schema.orders.total })
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.publicationId, pub.id),
          ne(schema.orders.status, "cancelled"),
          gte(schema.orders.createdAt, range.from),
          lt(schema.orders.createdAt, range.end),
        ),
      ),
  ]);

  const page_counts = new Map<number, Counts>();
  for (const r of per_page)
    page_counts.set(r.page!, {
      pageViews: Number(r.pageViews ?? 0),
      readers: Number(r.readers ?? 0),
      hotspotClicks: Number(r.hotspotClicks ?? 0),
      productOpens: Number(r.productOpens ?? 0),
      shopClicks: Number(r.shopClicks ?? 0),
    });
  const hotspot_clicks = new Map(per_hotspot.map((r) => [r.hotspotId!, r.clicks]));
  // Product opens and shop clicks per page + SKU (and per SKU over all pages).
  const sku_events = new Map<string, { opens: number; shop: number }>();
  const bump = (key: string, type: string, n: number) => {
    const x = sku_events.get(key) ?? { opens: 0, shop: 0 };
    if (type === "product") x.opens += n;
    if (type === "cta") x.shop += n;
    sku_events.set(key, x);
  };
  for (const r of per_page_sku) {
    bump(`${r.page ?? 0}|${r.sku}`, r.type, r.n);
    bump(`*|${r.sku}`, r.type, r.n);
  }

  const ordered = new Map<string, { units: number; revenue: number }>();
  for (const o of order_rows)
    for (const it of o.items) {
      const x = ordered.get(it.sku) ?? { units: 0, revenue: 0 };
      x.units += it.qty;
      x.revenue += (it.price ?? 0) * it.qty;
      ordered.set(it.sku, x);
    }
  const section_readers = new Map(per_section.map((r) => [Number(r.idx), Number(r.readers)]));

  const t = totals[0];
  const ws = workspace.slug;
  const base = app_url();
  return {
    pub,
    workspace,
    range: range.label,
    currency: order_rows[0]?.currency || pub.settings?.currency || workspace.settings?.currency || "EUR",
    readerUrl: `${base ?? ""}/v/${ws}/${pub.slug}`,
    shortUrl: pub.alias ? `${base ?? ""}/c/${pub.alias}` : null,
    absoluteLinks: Boolean(base),
    totals: {
      views: Number(t?.views ?? 0),
      readers: Number(t?.readers ?? 0),
      pageViews: Number(t?.pageViews ?? 0),
      hotspotClicks: Number(t?.hotspotClicks ?? 0),
      productOpens: Number(t?.productOpens ?? 0),
      shopClicks: Number(t?.shopClicks ?? 0),
      orders: order_rows.length,
      revenue: order_rows.reduce((s, o) => s + o.total, 0),
    },
    sections: sections.map((s, i) => ({ ...s, readers: section_readers.get(i) ?? 0 })),
    pages: pages.map((p) => ({
      pageNumber: p.pageNumber,
      section: section_of(sections, p.pageNumber),
      hotspots: p.overlays.items,
      skus: skus_of(p.overlays),
      counts: page_counts.get(p.pageNumber) ?? zero(),
    })),
    products,
    hotspotClicks: hotspot_clicks,
    skuEvents: sku_events,
    ordered,
    daily: daily.map((d) => ({
      date: d.date,
      views: Number(d.views ?? 0),
      readers: Number(d.readers ?? 0),
      pageViews: Number(d.pageViews ?? 0),
      hotspotClicks: Number(d.hotspotClicks ?? 0),
      productOpens: Number(d.productOpens ?? 0),
      shopClicks: Number(d.shopClicks ?? 0),
    })),
  };
}

function skus_of(overlays: PageOverlays): string[] {
  return [...new Set(overlays.items.flatMap((h) => (h.action.type === "product" ? h.action.skus : [])))];
}

const rate = (part: number, whole: number) => (whole > 0 ? part / whole : null);
const pct = (v: number | null): Cell => (v === null ? null : { v, format: "percent" });
const money = (v: number | null | undefined): Cell => (v === null || v === undefined ? null : { v, format: "money" });

/** The report as Excel sheets: Summary, Contents, Pages, Products, Hotspots, Daily. */
export function report_sheets(r: ReportData): Sheet[] {
  const sum = (pages: ReportData["pages"], k: keyof Counts) => pages.reduce((s, p) => s + p.counts[k], 0);
  const all_hotspots = r.pages.flatMap((p) => p.hotspots);
  const product_hotspots = all_hotspots.filter((h) => h.action.type === "product");
  const unknown_skus = [...new Set(r.pages.flatMap((p) => p.skus))].filter((s) => !r.products.has(s));

  // ---- Summary
  const kv = (label: string, value: Cell): Cell[] => [{ v: label, style: "muted" }, value];
  const summary: Sheet = {
    name: "Summary",
    widths: [30, 60],
    rows: [
      [{ v: r.pub.name, style: "title" }],
      [{ v: `Publication report · ${BRAND.name}`, style: "muted" }],
      [],
      [{ v: "Publication", style: "subtitle" }],
      kv("Workspace", r.workspace.name),
      kv("Status", r.pub.status),
      kv("Pages", r.pages.length),
      kv("Reader link", r.absoluteLinks ? { v: r.readerUrl, link: r.readerUrl } : r.readerUrl),
      ...(r.shortUrl ? [kv("Short link", r.absoluteLinks ? { v: r.shortUrl, link: r.shortUrl } : r.shortUrl)] : []),
      kv("Published", r.pub.publishedAt ?? "Not yet"),
      [],
      [{ v: "Content", style: "subtitle" }],
      kv("Table of contents sections", r.sections.length),
      kv("Hotspots", all_hotspots.length),
      kv("Product hotspots", product_hotspots.length),
      kv("Different products", new Set(r.pages.flatMap((p) => p.skus)).size),
      kv("SKUs not found in your feeds", unknown_skus.length ? unknown_skus.join(", ") : 0),
      [],
      [{ v: `Readers · ${r.range.from} to ${r.range.to}`, style: "subtitle" }],
      kv("Opens", r.totals.views),
      kv("Readers (unique visits)", r.totals.readers),
      kv("Page views", r.totals.pageViews),
      kv("Hotspot clicks", r.totals.hotspotClicks),
      kv("Product opens", r.totals.productOpens),
      kv("Shop clicks", r.totals.shopClicks),
      kv("Orders", r.totals.orders),
      kv(`Order value (${r.currency})`, money(r.totals.revenue)),
      [],
      [{ v: "Notes", style: "subtitle" }],
      [{ v: "Pages and hotspots are the current draft in the editor.", style: "muted" }],
      [{ v: "Readers counts unique reading sessions; your team's draft previews are not counted.", style: "muted" }],
      [{ v: "Units ordered and order value are per product over the whole flipbook (orders don't record the page).", style: "muted" }],
      [{ v: `Created ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, style: "muted" }],
    ],
  };

  // ---- Contents (table of contents with analytics per section)
  const contents: Sheet = {
    name: "Contents",
    columns: [
      { header: "Section", width: 40 },
      { header: "Level", width: 8 },
      { header: "First page", width: 11 },
      { header: "Last page", width: 11 },
      { header: "Pages", width: 8 },
      { header: "Page views", width: 12 },
      { header: "Readers", width: 10 },
      { header: "Share of readers", width: 15 },
      { header: "Hotspot clicks", width: 14 },
      { header: "Product opens", width: 14 },
      { header: "Products", width: 10 },
      { header: "Units ordered", width: 14 },
      { header: `Order value (${r.currency})`, width: 18, format: "money" },
    ],
    rows: r.sections.map((s) => {
      const pages = r.pages.filter((p) => p.pageNumber >= s.page && p.pageNumber <= s.lastPage);
      const skus = new Set(pages.flatMap((p) => p.skus));
      const units = [...skus].reduce((n, sku) => n + (r.ordered.get(sku)?.units ?? 0), 0);
      const value = [...skus].reduce((n, sku) => n + (r.ordered.get(sku)?.revenue ?? 0), 0);
      return [
        { v: s.title, style: s.level === 0 ? "bold" : s.level === 1 ? "indent1" : "indent2" },
        s.level + 1,
        s.page,
        s.lastPage,
        s.lastPage - s.page + 1,
        sum(pages, "pageViews"),
        s.readers,
        pct(rate(s.readers, r.totals.readers)),
        sum(pages, "hotspotClicks"),
        sum(pages, "productOpens"),
        skus.size,
        units,
        money(value),
      ];
    }),
  };
  if (!contents.rows.length) contents.rows.push(["This publication has no table of contents yet. Add one on its Contents tab."]);

  // ---- Pages
  const pages_sheet: Sheet = {
    name: "Pages",
    columns: [
      { header: "Page", width: 7 },
      { header: "Section", width: 34 },
      { header: "Page views", width: 12 },
      { header: "Readers", width: 10 },
      { header: "Share of readers", width: 15 },
      { header: "Hotspots", width: 10 },
      { header: "Products", width: 10 },
      { header: "Hotspot clicks", width: 14 },
      { header: "Click rate", width: 11 },
      { header: "Product opens", width: 14 },
      { header: "Shop clicks", width: 12 },
      { header: "Product SKUs", width: 40 },
      { header: "Product names", width: 60 },
    ],
    rows: r.pages.map((p) => [
      p.pageNumber,
      p.section,
      p.counts.pageViews,
      p.counts.readers,
      pct(rate(p.counts.readers, r.totals.readers)),
      p.hotspots.length,
      p.skus.length,
      p.counts.hotspotClicks,
      pct(rate(p.counts.hotspotClicks, p.counts.pageViews)),
      p.counts.productOpens,
      p.counts.shopClicks,
      p.skus.join(", "),
      p.skus.map((s) => r.products.get(s)?.title ?? `${s} (not in feed)`).join(", "),
    ]),
  };

  // ---- Products: one row per product per hotspot
  const products_sheet: Sheet = {
    name: "Products",
    columns: [
      { header: "Page", width: 7 },
      { header: "Section", width: 30 },
      { header: "SKU", width: 16 },
      { header: "Product", width: 36 },
      { header: "Brand", width: 16 },
      { header: "Category", width: 22 },
      { header: "Price", width: 11, format: "money" },
      { header: "Sale price", width: 11, format: "money" },
      { header: "Currency", width: 9 },
      { header: "Availability", width: 13 },
      { header: "GTIN", width: 16 },
      { header: "In feed", width: 9 },
      { header: "Hotspot", width: 22 },
      { header: "Hotspot clicks", width: 14 },
      { header: "Opens on this page", width: 18 },
      { header: "Shop clicks on this page", width: 22 },
      { header: "Opens, all pages", width: 16 },
      { header: "Units ordered", width: 14 },
      { header: "Order value", width: 13, format: "money" },
      { header: "Product page", width: 40 },
      { header: "Image", width: 40 },
      { header: "Description", width: 60 },
    ],
    rows: r.pages.flatMap((p) =>
      p.hotspots.flatMap((h) =>
        h.action.type !== "product"
          ? []
          : h.action.skus.map((sku): Cell[] => {
              const prod = r.products.get(sku);
              const here = r.skuEvents.get(`${p.pageNumber}|${sku}`);
              const all = r.skuEvents.get(`*|${sku}`);
              const o = r.ordered.get(sku);
              const img = prod?.images[0];
              return [
                p.pageNumber,
                p.section,
                sku,
                prod?.title ?? "",
                prod?.brand ?? "",
                prod?.category ?? "",
                money(prod?.price),
                money(prod?.salePrice),
                prod?.currency ?? "",
                prod?.availability ?? "",
                prod?.gtin ?? "",
                prod ? (prod.active ? "Yes" : "Inactive") : "No",
                h.label ?? "",
                r.hotspotClicks.get(h.id) ?? 0,
                here?.opens ?? 0,
                here?.shop ?? 0,
                all?.opens ?? 0,
                o?.units ?? 0,
                money(o?.revenue ?? 0),
                prod?.url ? { v: prod.url, link: prod.url } : "",
                img ? { v: img, link: img } : "",
                prod?.description ?? "",
              ];
            }),
      ),
    ),
  };
  if (!products_sheet.rows.length) products_sheet.rows.push(["No product hotspots yet. Add them in the editor."]);

  // ---- Hotspots
  const hotspots_sheet: Sheet = {
    name: "Hotspots",
    columns: [
      { header: "Page", width: 7 },
      { header: "Section", width: 30 },
      { header: "Type", width: 12 },
      { header: "Label", width: 26 },
      { header: "Opens", width: 44 },
      { header: "Clicks", width: 9 },
      { header: "Click rate", width: 11 },
      { header: "Left %", width: 8, format: "decimal" },
      { header: "Top %", width: 8, format: "decimal" },
      { header: "Width %", width: 9, format: "decimal" },
      { header: "Height %", width: 9, format: "decimal" },
    ],
    rows: r.pages.flatMap((p) =>
      p.hotspots.map((h): Cell[] => {
        const clicks = r.hotspotClicks.get(h.id) ?? 0;
        return [
          p.pageNumber,
          p.section,
          ACTION_LABELS[h.action.type],
          h.label ?? "",
          hotspot_target(h),
          clicks,
          pct(rate(clicks, p.counts.pageViews)),
          { v: round(h.shape.x * 100), format: "decimal" },
          { v: round(h.shape.y * 100), format: "decimal" },
          { v: round(h.shape.w * 100), format: "decimal" },
          { v: round(h.shape.h * 100), format: "decimal" },
        ];
      }),
    ),
  };

  // ---- Daily
  const daily_sheet: Sheet = {
    name: "Daily",
    columns: [
      { header: "Date", width: 12, format: "date" },
      { header: "Opens", width: 9 },
      { header: "Readers", width: 10 },
      { header: "Page views", width: 12 },
      { header: "Hotspot clicks", width: 14 },
      { header: "Product opens", width: 14 },
      { header: "Shop clicks", width: 12 },
    ],
    rows: [...r.daily]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => [new Date(`${d.date}T00:00:00Z`), d.views, d.readers, d.pageViews, d.hotspotClicks, d.productOpens, d.shopClicks]),
  };

  return [summary, contents, pages_sheet, products_sheet, hotspots_sheet, daily_sheet];
}

const round = (n: number) => Math.round(n * 10) / 10;
