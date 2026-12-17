import type { DetectOptions } from "@/types/api";
import type { PageSplit } from "@/types/enums";
import type { Hotspot, PageOverlays, RectShape } from "@/types/overlay";
// Relative with .ts: this file also runs in worker threads, which have no "@/" paths (see pdfPage.ts).
import { hotspotSchema } from "../../../types/overlay.ts";

/**
 * Automatic hotspots ("auto-hotspotting").
 *
 * For one PDF page this finds:
 *  - annotations: PDF comments (square, note, free text…) whose text is hotspot JSON, the
 *              Publitas "hotspot annotation" format    -> a hotspot exactly where the comment is
 *  - links:    link annotations already in the PDF              -> link / page-jump hotspots
 *  - urls:     web addresses and emails printed as plain text  -> link hotspots
 *  - products: SKUs, GTINs, product URLs and product titles from the workspace's
 *              product feeds that appear on the page             -> product hotspots
 *
 * Product hotspots grow from the matched text to the nearest product photo on the
 * page, so the clickable area is the product, not just its tiny SKU caption.
 * Everything here is pure (no database, no mupdf objects) so it is easy to test.
 */

export type Rect = [number, number, number, number]; // x0, y0, x1, y1 in PDF points (top-left origin)

export const ALL_DETECTIONS: DetectOptions = { annotations: true, links: true, urls: true, products: true };

export type FoundLink = { rect: Rect; uri: string | null; targetPage: number | null };

/** A PDF comment and its text (filled from mupdf). */
export type FoundAnnotation = { rect: Rect; contents: string };

/** What the detector needs from a page (filled from mupdf by the worker). */
export type PageInput = {
  pageNumber: number;
  bounds: Rect;
  split: PageSplit;
  text: string;
  links: FoundLink[];
  imageBoxes: Rect[];
  /** PDF comments that hold hotspot JSON. */
  annotations?: FoundAnnotation[];
  /** Bounding rect of every occurrence of `needle` on the page. */
  search: (needle: string) => Rect[];
};

// ---- hotspot annotations ------------------------------------------------------------

type AnnotationHotspot = Omit<Hotspot, "id" | "shape">;
const actionSchema = hotspotSchema.shape.action;

/**
 * Reads a comment's text as a hotspot, or null when it is not hotspot JSON.
 *
 * Publitas format (developers.publitas.com, "Hotspot annotations"):
 *   {"type":"product","sku":"1234"}            sku may also be a list: ["1234","5678"]
 *   {"type":"video","source":"https://youtu.be/…","appearance":"embed","autoplay":false}
 *   {"type":"externalContent","source":"https://…","maxWidth":800,"maxHeight":600}
 *   "icon": false hides the hotspot marker.
 * Also: {"type":"link","url":"https://…"}, {"type":"page","page":12}, and any of our own
 * hotspot actions as stored in the editor (e.g. {"type":"image","assetId":"…"}).
 * Curly quotes from word processors are fixed; text around the JSON is ignored.
 */
export function parseHotspotAnnotation(contents: string): AnnotationHotspot | null {
  const text = contents.replace(/[“”„″]/g, '"').replace(/[‘’]/g, "'");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let d: Record<string, unknown>;
  try {
    const data: unknown = JSON.parse(text.slice(start, end + 1));
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    d = data as Record<string, unknown>;
  } catch {
    return null;
  }
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const num = (v: unknown) => (typeof v === "number" && v > 0 ? Math.round(v) : undefined);

  let action: unknown;
  switch (d.type) {
    case "product": {
      const raw = d.sku ?? d.skus ?? d.products;
      const skus = (Array.isArray(raw) ? raw : [raw])
        .map((x) => (x && typeof x === "object" ? ((x as Record<string, unknown>).sku ?? (x as Record<string, unknown>).id) : x))
        .map((x) => (typeof x === "string" || typeof x === "number" ? String(x).trim() : ""))
        .filter(Boolean);
      const open = d.open === "modal" || d.open === "shop" ? d.open : "overlay";
      action = { type: "product", skus, open, ...(d.quickAdd === true ? { quickAdd: true } : {}) };
      break;
    }
    case "link":
    case "url":
      action = { type: "link", url: str(d.url) ?? str(d.source) ?? str(d.href), newTab: d.newTab !== false };
      break;
    case "page":
      action = { type: "page", page: Number(d.page) };
      break;
    case "video": {
      const url = str(d.source) ?? str(d.url);
      if (d.source === "upload") {
        action = d; // one of ours, with an assetId
        break;
      }
      // Links play from their address (YouTube, Vimeo or .mp4); only "upload" is told apart.
      action = {
        type: "video",
        source: url && /vimeo\.com/i.test(url) ? "vimeo" : "youtube",
        url,
        display: d.appearance === "embed" || d.appearance === "animatedContent" || d.display === "inline" ? "inline" : "popup",
        autoplay: d.autoplay === true,
      };
      break;
    }
    case "externalContent":
    case "external":
      action = { type: "external", url: str(d.source) ?? str(d.url), maxWidth: num(d.maxWidth), maxHeight: num(d.maxHeight) };
      break;
    default:
      action = d; // our own action JSON
  }

  const parsed = actionSchema.safeParse(action);
  if (!parsed.success) return null;
  const label = str(d.label) ?? str(d.title);
  return {
    zIndex: 2,
    ...(label ? { label: label.slice(0, 200) } : {}),
    ...(d.icon === false ? { style: { icon: "hidden" as const } } : {}),
    action: parsed.data,
  };
}

// ---- geometry ------------------------------------------------------------------

const union = (a: Rect, b: Rect): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const area = (r: Rect) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
const intersection = (a: Rect, b: Rect) => area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);

/** Maps a rect (PDF points) into normalized coords of an output page (a whole page or one half of a spread). */
export function toPageShape(rect: Rect, page: Rect, split: PageSplit): RectShape | null {
  const [px0, py0, px1, py1] = page;
  const fullW = px1 - px0;
  const h = py1 - py0;
  const offset = split === "right" ? fullW / 2 : 0;
  const w = split === "full" ? fullW : fullW / 2;
  const x0 = Math.max(0, (rect[0] - px0 - offset) / w);
  const x1 = Math.min(1, (rect[2] - px0 - offset) / w);
  const y0 = Math.max(0, (rect[1] - py0) / h);
  const y1 = Math.min(1, (rect[3] - py0) / h);
  if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return null;
  const r = (n: number) => Math.round(n * 10000) / 10000;
  return { kind: "rect", x: r(x0), y: r(y0), w: r(x1 - x0), h: r(y1 - y0) };
}

/** Grows a small text rect to a comfortable click target (≥ minW × minH points), centred on the text. */
function padRect(r: Rect, page: Rect, minW: number, minH: number): Rect {
  const cx = (r[0] + r[2]) / 2;
  const cy = (r[1] + r[3]) / 2;
  const w = Math.max(r[2] - r[0] + 8, minW);
  const h = Math.max(r[3] - r[1] + 6, minH);
  return [Math.max(page[0], cx - w / 2), Math.max(page[1], cy - h / 2), Math.min(page[2], cx + w / 2), Math.min(page[3], cy + h / 2)];
}

/**
 * The product photo that belongs to a caption: an image block that overlaps the text
 * horizontally and sits just above/below it (or contains it). Returns the closest one.
 */
function nearestImage(text: Rect, images: Rect[], page: Rect): Rect | null {
  const pageH = page[3] - page[1];
  let best: { r: Rect; d: number } | null = null;
  for (const img of images) {
    if (area(img) > area(page) * 0.6) continue; // full-page background, not a product photo
    const overlapX = Math.min(text[2], img[2]) - Math.max(text[0], img[0]);
    const minW = Math.min(text[2] - text[0], img[2] - img[0]);
    if (overlapX < minW * 0.3) continue;
    const gap = text[1] >= img[3] ? text[1] - img[3] : img[1] >= text[3] ? img[1] - text[3] : 0;
    if (gap > pageH * 0.08) continue;
    if (!best || gap < best.d) best = { r: img, d: gap };
  }
  return best?.r ?? null;
}

// ---- matching ------------------------------------------------------------------

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'()]+[^\s<>"'().,;:!?]/gi;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

/** "https://www.Shop.com/a/?x" -> "shop.com/a/?x" (for comparing printed and feed URLs). */
export const normalizeUrl = (u: string) =>
  u
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[#].*$/, "")
    .replace(/\/+$/, "");

const normToken = (t: string) => t.toUpperCase().replace(/^[^\w]+|[^\w]+$/g, "");

export type IndexedProduct = { sku: string; title: string; gtin: string | null; url: string | null };

/** Lookups built once per workspace, used for every page. */
export type ProductIndex = {
  bySku: Map<string, string>;
  byGtin: Map<string, string>;
  byUrl: Map<string, string>;
  titles: { needle: string; sku: string }[];
  size: number;
};

const MIN_SKU_LENGTH = 4; // shorter codes ("12", "A1") match too much ordinary text
const MAX_TITLE_PRODUCTS = 5000; // title matching scans every title per page

export function buildProductIndex(products: IndexedProduct[]): ProductIndex {
  const bySku = new Map<string, string>();
  const byGtin = new Map<string, string>();
  const byUrl = new Map<string, string>();
  const titles: { needle: string; sku: string }[] = [];
  for (const p of products) {
    const k = normToken(p.sku);
    if (k.length >= MIN_SKU_LENGTH) bySku.set(k, p.sku);
    if (p.gtin && /^\d{8,14}$/.test(p.gtin)) byGtin.set(p.gtin, p.sku);
    if (p.url) byUrl.set(normalizeUrl(p.url), p.sku);
  }
  if (products.length <= MAX_TITLE_PRODUCTS) {
    for (const p of products) {
      const t = p.title.trim();
      // Only distinctive titles: 3+ words and 12+ characters ("Oak serving board", not "Mug").
      if (t.length >= 12 && t.split(/\s+/).length >= 3) titles.push({ needle: t, sku: p.sku });
    }
  }
  return { bySku, byGtin, byUrl, titles, size: products.length };
}

type ProductHit = { sku: string; needle: string; why: "sku" | "gtin" | "url" | "title" };

/** Which products are mentioned on the page, and the exact text to locate each one. */
export function findProductMentions(text: string, index: ProductIndex): ProductHit[] {
  const hits = new Map<string, ProductHit>();
  for (const raw of text.split(/[\s,;:()[\]"'|]+/)) {
    const tok = normToken(raw);
    if (!tok) continue;
    const sku = index.bySku.get(tok);
    if (sku && !hits.has(sku)) hits.set(sku, { sku, needle: raw.replace(/^[^\w]+|[^\w]+$/g, ""), why: "sku" });
    if (/^\d{8,14}$/.test(tok)) {
      const g = index.byGtin.get(tok);
      if (g && !hits.has(g)) hits.set(g, { sku: g, needle: tok, why: "gtin" });
    }
  }
  for (const m of text.match(URL_RE) ?? []) {
    const sku = index.byUrl.get(normalizeUrl(m));
    if (sku && !hits.has(sku)) hits.set(sku, { sku, needle: m, why: "url" });
  }
  if (index.titles.length) {
    const flat = text.replace(/\s+/g, " ").toLowerCase();
    for (const t of index.titles) {
      if (!hits.has(t.sku) && flat.includes(t.needle.toLowerCase())) hits.set(t.sku, { sku: t.sku, needle: t.needle, why: "title" });
    }
  }
  return [...hits.values()];
}

// ---- detection -----------------------------------------------------------------

/** All automatic hotspots for one output page (ids start with "auto_"). */
export function detectPage(input: PageInput, opts: DetectOptions, products?: ProductIndex): Hotspot[] {
  const { pageNumber, bounds, split } = input;
  const out: { rect: Rect; hotspot: Omit<Hotspot, "shape"> }[] = [];
  const pageW = bounds[2] - bounds[0];
  const pageH = bounds[3] - bounds[1];
  let n = 0;
  const id = (kind: string) => `auto_${kind}_${pageNumber}_${n++}`;

  // 0. Hotspot annotations: placed exactly where the designer drew them.
  const annotatedSkus = new Set<string>();
  if (opts.annotations !== false) {
    for (const a of input.annotations ?? []) {
      const h = parseHotspotAnnotation(a.contents);
      if (!h) continue;
      if (h.action.type === "product") h.action.skus.forEach((s) => annotatedSkus.add(s));
      out.push({ rect: a.rect, hotspot: { ...h, id: id("annot") } });
    }
  }

  // 1. Link annotations in the PDF.
  if (opts.links) {
    for (const link of input.links) {
      if (link.uri && /^(https?:|mailto:|tel:)/i.test(link.uri)) {
        out.push({
          rect: link.rect,
          hotspot: { id: id("link"), zIndex: 0, label: link.uri.slice(0, 200), action: { type: "link", url: link.uri, newTab: true } },
        });
      } else if (link.targetPage != null) {
        out.push({
          rect: link.rect,
          hotspot: { id: id("page"), zIndex: 0, label: `Go to page ${link.targetPage + 1}`, action: { type: "page", page: link.targetPage + 1 } },
        });
      }
    }
  }
  const annotationRects = out.map((o) => o.rect);

  // 2. Web addresses and emails printed as text (skipped where a PDF link already covers them).
  if (opts.urls) {
    const seen = new Set<string>();
    const found = [
      ...(input.text.match(URL_RE) ?? []).map((m) => ({ m, url: /^https?:/i.test(m) ? m : `https://${m}` })),
      ...(input.text.match(EMAIL_RE) ?? []).map((m) => ({ m, url: `mailto:${m}` })),
    ];
    for (const { m, url } of found) {
      if (seen.has(m)) continue;
      seen.add(m);
      // A printed product URL becomes a product hotspot instead (step 3).
      if (opts.products && products?.byUrl.has(normalizeUrl(m))) continue;
      for (const hit of input.search(m).slice(0, 3)) {
        const r = padRect(hit, bounds, 0, pageH * 0.025);
        if (annotationRects.some((a) => intersection(a, r) > area(r) * 0.3)) continue;
        out.push({ rect: r, hotspot: { id: id("url"), zIndex: 0, label: m.slice(0, 200), action: { type: "link", url, newTab: true } } });
      }
    }
  }

  // 3. Products from the feed: SKU / GTIN / product URL / title -> product hotspot on the photo.
  if (opts.products && products && products.size > 0) {
    const groups: { rect: Rect; skus: string[]; label: string }[] = [];
    for (const hit of findProductMentions(input.text, products)) {
      const textRect = input.search(hit.needle)[0];
      if (!textRect) continue;
      const photo = nearestImage(textRect, input.imageBoxes, bounds);
      const rect = photo ? union(photo, textRect) : padRect(textRect, bounds, pageW * 0.12, pageH * 0.06);
      // Two products on the same photo (a set) share one hotspot.
      const same = groups.find((g) => intersection(g.rect, rect) > Math.min(area(g.rect), area(rect)) * 0.7);
      if (same) {
        same.skus.push(hit.sku);
        same.rect = union(same.rect, rect);
      } else {
        groups.push({ rect, skus: [hit.sku], label: hit.sku });
      }
    }
    for (const g of groups) {
      if (g.skus.every((s) => annotatedSkus.has(s))) continue; // the designer already placed these
      out.push({
        rect: g.rect,
        hotspot: {
          id: id("product"),
          zIndex: 1,
          label: g.skus.length > 1 ? `${g.skus.length} products` : g.label,
          action: { type: "product", skus: g.skus, open: "overlay" },
        },
      });
    }
  }

  return out.flatMap(({ rect, hotspot }) => {
    const shape = toPageShape(rect, bounds, split);
    return shape ? [{ ...hotspot, shape } as Hotspot] : [];
  });
}

/**
 * Adds detected hotspots to a page's existing ones, skipping any that would duplicate
 * what is there: same link / product, or an area mostly covered by an existing hotspot.
 * Existing (hand-made) hotspots are never changed.
 */
export function mergeDetected(existing: PageOverlays, detected: Hotspot[]): { overlays: PageOverlays; added: number } {
  const items = [...existing.items];
  const shapeRect = (h: Hotspot): Rect => [h.shape.x, h.shape.y, h.shape.x + h.shape.w, h.shape.y + h.shape.h];
  const ids = new Set(items.map((h) => h.id));
  let added = 0;

  for (const d of detected) {
    const r = shapeRect(d);
    const duplicate = items.some((h) => {
      const sameTarget =
        (h.action.type === "link" && d.action.type === "link" && h.action.url === d.action.url) ||
        (h.action.type === "page" && d.action.type === "page" && h.action.page === d.action.page) ||
        (h.action.type === "product" && d.action.type === "product" && d.action.skus.every((s) => h.action.type === "product" && h.action.skus.includes(s)));
      const covered = intersection(shapeRect(h), r) > area(r) * 0.5;
      return (sameTarget && intersection(shapeRect(h), r) > 0) || covered || (sameTarget && h.action.type === "product");
    });
    if (duplicate) continue;
    let hid = d.id;
    while (ids.has(hid)) hid = `${d.id}_${Math.random().toString(36).slice(2, 6)}`;
    ids.add(hid);
    items.push({ ...d, id: hid });
    added++;
  }
  return { overlays: { schemaVersion: 1, items }, added };
}
