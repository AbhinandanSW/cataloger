import Papa from "papaparse";
import { XMLParser } from "fast-xml-parser";
import type { FeedSourceType } from "@/types/enums";
import type { FeedField, FeedFieldMapping } from "@/types/settings";

/**
 * Product feed parsing (SERVER ONLY): TSV / CSV files and XML feeds such as
 * Google Shopping RSS. Every row becomes a flat { column: string } record.
 */

export type FeedTable = { columns: string[]; rows: Record<string, string>[] };

const MAX_BYTES = 100 * 1024 * 1024;

/** Downloads a feed (http/https only) with a timeout and size cap. */
export async function fetchFeedText(url: string): Promise<string> {
  if (!/^https?:\/\//i.test(url)) throw new Error("Feed URL must start with http:// or https://");
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000), redirect: "follow" });
  if (!res.ok) throw new Error(`Feed URL returned ${res.status} ${res.statusText}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) throw new Error("Feed is larger than 100 MB");
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("Feed is larger than 100 MB");
  return text;
}

/** Reads a feed from its URL or its uploaded file in storage. */
export async function readFeedSource(source: { sourceUrl: string | null; fileKey: string | null }): Promise<string> {
  if (source.fileKey) {
    const { getFile } = await import("./storage");
    return (await getFile(source.fileKey)).toString("utf8");
  }
  if (source.sourceUrl) return fetchFeedText(source.sourceUrl);
  throw new Error("This feed has no URL or file");
}

/** Guesses the format from the content when the type is unknown or wrong. */
export function detectType(text: string, hint?: FeedSourceType): "tsv" | "csv" | "xml" {
  const head = text.trimStart().slice(0, 500);
  if (head.startsWith("<")) return "xml";
  if (hint === "tsv" || hint === "csv") return hint;
  const firstLine = head.split(/\r?\n/)[0] ?? "";
  return firstLine.split("\t").length > firstLine.split(",").length ? "tsv" : "csv";
}

export function parseFeed(text: string, type: "tsv" | "csv" | "xml"): FeedTable {
  if (type === "xml") return parseXml(text);
  const result = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    delimiter: type === "tsv" ? "\t" : "",
    transformHeader: (h) => h.trim(),
  });
  const columns = (result.meta.fields ?? []).filter(Boolean);
  return { columns, rows: result.data };
}

/** Flattens an XML node's children into "key: text" (namespaces like g: removed). */
function flatten(node: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith("@_")) continue;
    if (Array.isArray(v)) out[k] = v.map(textOf).filter(Boolean).join("|");
    else out[k] = textOf(v);
  }
  return out;
}

function textOf(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("#text" in o) return String(o["#text"]);
    return "";
  }
  return String(v).trim();
}

/** Finds the repeating product element: rss.channel.item, feed.entry, or the largest array of objects. */
function findItems(doc: unknown): Record<string, unknown>[] {
  const d = doc as Record<string, Record<string, Record<string, unknown>>>;
  const direct = d?.rss?.channel?.item ?? (d as Record<string, Record<string, unknown>>)?.feed?.entry;
  if (direct) return (Array.isArray(direct) ? direct : [direct]) as Record<string, unknown>[];

  let best: Record<string, unknown>[] = [];
  const walk = (n: unknown, depth: number) => {
    if (!n || typeof n !== "object" || depth > 6) return;
    if (Array.isArray(n)) {
      if (n.length > best.length && n.every((x) => x && typeof x === "object")) best = n as Record<string, unknown>[];
      n.forEach((x) => walk(x, depth + 1));
      return;
    }
    Object.values(n).forEach((x) => walk(x, depth + 1));
  };
  walk(doc, 0);
  return best;
}

function parseXml(text: string): FeedTable {
  const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true });
  const items = findItems(parser.parse(text)).map(flatten);
  const columns = [...new Set(items.slice(0, 200).flatMap((r) => Object.keys(r)))];
  return { columns, rows: items };
}

// ---- mapping ------------------------------------------------------------------

const SYNONYMS: Record<FeedField, string[]> = {
  sku: ["sku", "id", "item_id", "product_id", "item_group_id", "article_number", "artikelnummer"],
  title: ["title", "name", "product_name", "product_title"],
  description: ["description", "short_description", "long_description"],
  brand: ["brand", "manufacturer", "vendor"],
  category: ["product_type", "category", "google_product_category"],
  price: ["price", "regular_price", "list_price"],
  salePrice: ["sale_price", "special_price", "discount_price", "offer_price"],
  url: ["link", "url", "product_url", "deeplink"],
  images: ["image_link", "image", "image_url", "images", "additional_image_link"],
  availability: ["availability", "stock", "in_stock", "stock_status"],
  gtin: ["gtin", "ean", "upc", "barcode"],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Picks the most likely feed column for each product field. */
export function suggestMapping(columns: string[]): FeedFieldMapping {
  const byNorm = new Map(columns.map((c) => [norm(c), c]));
  const mapping: FeedFieldMapping = {};
  const used = new Set<string>();
  for (const [field, names] of Object.entries(SYNONYMS) as [FeedField, string[]][]) {
    const hit = names.map((n) => byNorm.get(n)).find((c) => c && !used.has(c));
    if (hit) {
      mapping[field] = hit;
      used.add(hit);
    }
  }
  return mapping;
}

export const REQUIRED_FIELDS: FeedField[] = ["sku", "title", "price", "url"];

export type MappedProduct = {
  sku: string;
  title: string;
  description: string | null;
  brand: string | null;
  category: string | null;
  price: number | null;
  salePrice: number | null;
  url: string | null;
  images: string[];
  availability: string | null;
  gtin: string | null;
};

/** "1.299,00 EUR" / "1,299.00 USD" / "89.95" -> number (or null). */
export function parsePrice(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.replace(/\s/g, "").match(/-?[\d.,]+/);
  if (!m) return null;
  let s = m[0];
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", "."); // 1.299,00
  else s = s.replace(/,/g, ""); // 1,299.00
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Applies a mapping to one row; returns an error message for rows that cannot be imported. */
export function mapRow(row: Record<string, string>, mapping: FeedFieldMapping): MappedProduct | { error: string } {
  const get = (f: FeedField) => {
    const col = mapping[f];
    const v = col ? row[col] : undefined;
    return v != null && String(v).trim() !== "" ? String(v).trim() : null;
  };
  const sku = get("sku");
  const title = get("title");
  if (!sku) return { error: "Missing SKU" };
  if (!title) return { error: `SKU ${sku}: missing title` };
  const url = get("url");
  return {
    sku: sku.slice(0, 200),
    title: title.slice(0, 500),
    description: get("description")?.slice(0, 5000) ?? null,
    brand: get("brand"),
    category: get("category"),
    price: parsePrice(get("price") ?? undefined),
    salePrice: parsePrice(get("salePrice") ?? undefined),
    url: url && /^https?:\/\//i.test(url) ? url : null,
    images: (get("images") ?? "")
      .split(/[|,\s]+/)
      // Absolute links, or this site's own files (e.g. /api/internal/files/… from the media library).
      .filter((u) => /^https?:\/\//i.test(u) || /^\/[^/]/.test(u))
      .slice(0, 6),
    availability: get("availability"),
    gtin: get("gtin"),
  };
}
