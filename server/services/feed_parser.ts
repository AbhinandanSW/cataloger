import Papa from "papaparse";
import { XMLParser } from "fast-xml-parser";
import type { FeedSourceType } from "@/types/enums";
import { fetch_public, FetchLimitError } from "./public_fetch";
import type { FeedField, FeedFieldMapping } from "@/types/settings";

/**
 * Product feed parsing (SERVER ONLY): TSV / CSV files and XML feeds such as
 * Google Shopping RSS. Every row becomes a flat { column: string } record.
 */

export type FeedTable = { columns: string[]; rows: Record<string, string>[] };

const MAX_BYTES = 100 * 1024 * 1024;

/**
 * Downloads a feed: public http(s) addresses only (every redirect hop is checked, at most 3),
 * with a timeout, and a size cap that stops the download as soon as it is passed.
 */
export async function fetch_feed_text(url: string): Promise<string> {
  if (!/^https?:\/\//i.test(url)) throw new Error("Feed URL must start with http:// or https://");
  try {
    const { body } = await fetch_public(url, { max_bytes: MAX_BYTES, timeout_ms: 60_000 });
    return body.toString("utf8");
  } catch (err) {
    // A generic message: the status of a refused or failing address is not passed on.
    if (err instanceof FetchLimitError) throw new Error("Feed is larger than 100 MB");
    throw new Error("The feed URL could not be read. It must be a public web address.");
  }
}

/** Reads a feed from its URL or its uploaded file in storage. */
export async function read_feed_source(source: { sourceUrl: string | null; fileKey: string | null }): Promise<string> {
  if (source.fileKey) {
    const { get_file } = await import("./storage");
    return (await get_file(source.fileKey)).toString("utf8");
  }
  if (source.sourceUrl) return fetch_feed_text(source.sourceUrl);
  throw new Error("This feed has no URL or file");
}

/** Guesses the format from the content when the type is unknown or wrong. */
export function detect_type(text: string, hint?: FeedSourceType): "tsv" | "csv" | "xml" {
  const head = text.trimStart().slice(0, 500);
  if (head.startsWith("<")) return "xml";
  if (hint === "tsv" || hint === "csv") return hint;
  const first_line = head.split(/\r?\n/)[0] ?? "";
  return first_line.split("\t").length > first_line.split(",").length ? "tsv" : "csv";
}

/** Limits that keep one feed from tying up the server: parsing runs on the shared event loop. */
const MAX_COLUMNS = 1000;
const MAX_HEADER_CHARS = 100_000;
const MAX_XML_ELEMENTS = 2_000_000;
const MAX_TAG_NAME = 256;

export function parse_feed(text: string, type: "tsv" | "csv" | "xml"): FeedTable {
  if (type === "xml") return parse_xml(text);
  const body = text.replace(/^﻿/, "");
  const end = body.indexOf("\n");
  const header_line = end === -1 ? body : body.slice(0, end);
  const delimiters = type === "tsv" ? ["\t"] : [",", "\t", ";", "|"]; // the ones the parser may guess
  if (header_line.length > MAX_HEADER_CHARS || delimiters.some((d) => header_line.split(d).length > MAX_COLUMNS)) {
    throw new Error(`The first line has too many columns (at most ${MAX_COLUMNS}).`);
  }
  // Names made unique here, so the parser never has to rename repeated column names itself.
  const seen = new Set<string>();
  const result = Papa.parse<Record<string, string>>(body, {
    header: true,
    skipEmptyLines: "greedy",
    delimiter: type === "tsv" ? "\t" : "",
    transformHeader: (h, i) => {
      const name = h.trim();
      const unique = seen.has(name) ? `${name}_${i + 1}` : name;
      seen.add(unique);
      return unique;
    },
  });
  const columns = (result.meta.fields ?? []).filter(Boolean);
  return { columns, rows: result.data };
}

/** Flattens an XML node's children into "key: text" (namespaces like g: removed). */
function flatten(node: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith("@_")) continue;
    if (Array.isArray(v)) out[k] = v.map(text_of).filter(Boolean).join("|");
    else out[k] = text_of(v);
  }
  return out;
}

function text_of(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("#text" in o) return String(o["#text"]);
    return "";
  }
  return String(v).trim();
}

/** Finds the repeating product element: rss.channel.item, feed.entry, or the largest array of objects. */
function find_items(doc: unknown): Record<string, unknown>[] {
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

function parse_xml(text: string): FeedTable {
  let elements = 0;
  for (let at = text.indexOf("<"); at !== -1; at = text.indexOf("<", at + 1)) {
    if (++elements > MAX_XML_ELEMENTS) throw new Error(`The feed has more than ${MAX_XML_ELEMENTS.toLocaleString("en")} XML elements.`);
  }
  if (new RegExp(`<[^\\s>/!?]{${MAX_TAG_NAME + 1}}`).test(text)) throw new Error("The feed has an XML tag name that is too long.");
  // jPath off: the parser would otherwise rebuild the full tag path string for every element.
  const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true, jPath: false });
  const items = find_items(parser.parse(text)).map(flatten);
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
export function suggest_mapping(columns: string[]): FeedFieldMapping {
  const by_norm = new Map(columns.map((c) => [norm(c), c]));
  const mapping: FeedFieldMapping = {};
  const used = new Set<string>();
  for (const [field, names] of Object.entries(SYNONYMS) as [FeedField, string[]][]) {
    const hit = names.map((n) => by_norm.get(n)).find((c) => c && !used.has(c));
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
export function parse_price(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.replace(/\s/g, "").match(/-?[\d.,]+/);
  if (!m) return null;
  let s = m[0];
  const last_comma = s.lastIndexOf(",");
  const last_dot = s.lastIndexOf(".");
  if (last_comma > last_dot) s = s.replace(/\./g, "").replace(",", "."); // 1.299,00
  else s = s.replace(/,/g, ""); // 1,299.00
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Applies a mapping to one row; returns an error message for rows that cannot be imported. */
export function map_row(row: Record<string, string>, mapping: FeedFieldMapping): MappedProduct | { error: string } {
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
    brand: get("brand")?.slice(0, 200) ?? null,
    category: get("category")?.slice(0, 500) ?? null,
    price: parse_price(get("price") ?? undefined),
    salePrice: parse_price(get("salePrice") ?? undefined),
    url: url && url.length <= 2048 && /^https?:\/\//i.test(url) ? url : null,
    images: (get("images") ?? "")
      .split(/[|,\s]+/)
      // Absolute links, or this site's own files (e.g. /api/internal/files/… from the media library).
      .filter((u) => /^https?:\/\//i.test(u) || /^\/[^/]/.test(u))
      .filter((u) => u.length <= 2048)
      .slice(0, 6),
    availability: get("availability")?.slice(0, 100) ?? null,
    gtin: get("gtin")?.slice(0, 50) ?? null,
  };
}
