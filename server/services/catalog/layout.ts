import { PAGE_SIZE_POINTS, type CatalogLayout, type CatalogRecipe, type CatalogSection } from "@/types/catalog";
import type { TocEntry } from "@/types/overlay";

/**
 * Catalog layout: turns a recipe and its products into pages of positioned boxes, text lines
 * and hotspot areas (PDF points, top-left origin). No drawing and no database here; render.ts
 * draws the result, build.ts feeds it. `measure` gives a text's width in a font, so lines can
 * be wrapped and shortened to fit.
 */

export type CatalogProduct = {
  sku: string;
  title: string;
  brand: string | null;
  description: string | null;
  price: number | null;
  salePrice: number | null;
  currency: string;
  image: string | null;
  url: string | null;
};

export type FontName = "regular" | "bold";
export type Measure = (text: string, font: FontName, size: number) => number;
export type ImageSrc = { kind: "url"; url: string } | { kind: "asset"; assetId: string };

export type Item =
  | { kind: "rect"; x: number; y: number; w: number; h: number; color: string }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { kind: "image"; src: ImageSrc; x: number; y: number; w: number; h: number; fit: "contain" | "cover"; pad?: number }
  /** One line of text; `y` is the baseline, `x` the left edge (or right edge / centre with align). */
  | { kind: "text"; text: string; x: number; y: number; font: FontName; size: number; color: string; align?: "left" | "right" | "center" };

export type PageHotspot = {
  x: number;
  y: number;
  w: number;
  h: number;
  action:
    | { type: "product"; skus: string[]; label: string; quickAdd: boolean }
    | { type: "page"; page: number; label: string }
    | { type: "link"; url: string; label: string };
};

export type LaidPage = {
  kind: "cover" | "contents" | "divider" | "products" | "back";
  /** What the page is, for the builder's page list ("Kitchen · 2 of 3"). */
  label: string;
  items: Item[];
  hotspots: PageHotspot[];
};

export type CatalogLayoutResult = {
  width: number;
  height: number;
  pages: LaidPage[];
  toc: TocEntry[];
  /** Products per section (after filters), for the builder. */
  counts: { sectionId: string; products: number }[];
  warnings: string[];
};

export type LayoutInput = {
  recipe: CatalogRecipe;
  sections: { section: CatalogSection; products: CatalogProduct[] }[];
  workspaceName: string;
  measure: Measure;
  /** The cover image chosen in Media, if any. */
  coverImage?: ImageSrc | null;
};

// ---- colours & text ----------------------------------------------------------------

const INK = "#10302a";
const MUTED = "#6b7c77";
const FAINT = "#a3afab";
const CARD = "#f4f1ec";
const LINE = "#e3e0da";
const WHITE = "#ffffff";

/** Mixes two #rrggbb colours; t = 0 gives a, 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * A price for print. The built-in PDF font covers Latin letters, € $ £ ¥ and similar; for
 * currencies whose sign it lacks (₹, ₽, ₩…) the code is used instead ("INR 6,200.00").
 */
export function format_price(value: number, currency: string): string {
  const fmt = (display: "narrowSymbol" | "code") =>
    new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: display }).format(value).replace(/[   ]/g, " ");
  try {
    const symbol = fmt("narrowSymbol");
    return /[^ -ÿ€]/.test(symbol) ? fmt("code") : symbol;
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

/**
 * Splits text into lines no wider than `maxWidth`; at most `maxLines`, the last one shortened
 * with "…" when the text does not fit. Words longer than a line are cut.
 * Linear in the text it lays out: a cut is found in one pass over the characters, and it stops
 * once it has one line more than it keeps, so long unbroken input (a URL, a feed value) is cheap.
 */
export function wrap(measure: Measure, text: string, font: FontName, size: number, max_width: number, max_lines = Infinity): string[] {
  const width = (s: string) => measure(s, font, size);
  const fits = (s: string) => width(s) <= max_width;
  /** How many characters of `chars` fit on one line (at least 1). Reads only as far as the cut. */
  const fit_count = (chars: string[]) => {
    let w = 0;
    let n = 0;
    while (n < chars.length) {
      w += width(chars[n]);
      if (w > max_width) break;
      n++;
    }
    return Math.max(1, n);
  };
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length && lines.length <= max_lines; i++) {
    let chars = Array.from(words[i]);
    // A word wider than the line: cut it.
    for (let n = fit_count(chars); n < chars.length && lines.length <= max_lines; n = fit_count(chars)) {
      if (line) lines.push(line);
      line = "";
      lines.push(chars.slice(0, n).join(""));
      chars = chars.slice(n);
    }
    if (lines.length > max_lines) break;
    const word = chars.join("");
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line && lines.length <= max_lines) lines.push(line);
  if (lines.length <= max_lines) return lines;
  const kept = lines.slice(0, max_lines);
  let last = kept[max_lines - 1];
  while (last && !fits(`${last}…`)) last = last.slice(0, -1).trimEnd();
  kept[max_lines - 1] = `${last}…`;
  return kept;
}

// ---- layout ----------------------------------------------------------------------------

type Ctx = LayoutInput & { W: number; H: number; M: number; accent: string };

/** Text lines from the top of a box: returns the items and the y below the last line. */
function text_block(
  ctx: Ctx,
  lines: string[],
  x: number,
  top: number,
  font: FontName,
  size: number,
  color: string,
  leading = size * 1.25,
  align: "left" | "right" | "center" = "left",
): { items: Item[]; bottom: number } {
  const items: Item[] = lines.map((text, i) => ({ kind: "text", text, x, y: top + size * 0.95 + i * leading, font, size, color, align }));
  return { items, bottom: top + lines.length * leading };
}

/** Price line: the sale price in the accent colour with the old price struck through. */
function price_items(ctx: Ctx, p: CatalogProduct, x: number, baseline: number, size: number): Item[] {
  if (!ctx.recipe.show.price || p.price === null) return [];
  const on_sale = p.salePrice !== null && p.salePrice < p.price;
  const main = format_price(on_sale ? p.salePrice! : p.price, p.currency);
  const items: Item[] = [{ kind: "text", text: main, x, y: baseline, font: "bold", size, color: on_sale ? ctx.accent : INK }];
  if (on_sale) {
    const was = format_price(p.price, p.currency);
    const wx = x + ctx.measure(main, "bold", size) + 8;
    const ww = ctx.measure(was, "regular", size * 0.8);
    items.push(
      { kind: "text", text: was, x: wx, y: baseline, font: "regular", size: size * 0.8, color: MUTED },
      { kind: "line", x1: wx, y1: baseline - size * 0.28, x2: wx + ww, y2: baseline - size * 0.28, color: MUTED, width: 0.7 },
    );
  }
  return items;
}

function meta_line(ctx: Ctx, p: CatalogProduct): string {
  return [ctx.recipe.show.brand ? p.brand : null, ctx.recipe.show.sku ? p.sku : null].filter(Boolean).join(" · ");
}

function product_hotspot(ctx: Ctx, p: CatalogProduct, x: number, y: number, w: number, h: number): PageHotspot {
  return { x, y, w, h, action: { type: "product", skus: [p.sku], label: p.title.slice(0, 200), quickAdd: ctx.recipe.quickAdd } };
}

/** For a product without a picture: its first letter, large and faint, in the picture box. */
function placeholder(ctx: Ctx, p: CatalogProduct, x: number, y: number, w: number, h: number): Item[] {
  const letter = (p.title.trim()[0] ?? "?").toUpperCase();
  const size = Math.min(w, h) * 0.42;
  return [{ kind: "text", text: letter, x: x + w / 2, y: y + h / 2 + size * 0.36, font: "bold", size, color: mix(CARD, ctx.accent, 0.16), align: "center" }];
}

/** A product card: picture on top, then name, brand/SKU, optional description and price. */
function card(ctx: Ctx, p: CatalogProduct, x: number, y: number, w: number, h: number, size: "lg" | "md" | "sm"): { items: Item[]; hotspot: PageHotspot } {
  const t = { lg: { title: 12, meta: 8.5, price: 13, desc: 8.5, descLines: 3 }, md: { title: 10.5, meta: 8, price: 11.5, desc: 8, descLines: 2 }, sm: { title: 9, meta: 7.2, price: 10, desc: 0, descLines: 0 } }[size];
  const show_desc = ctx.recipe.show.description && t.descLines > 0 && Boolean(p.description);
  const title_lines = wrap(ctx.measure, p.title, "bold", t.title, w, 2);
  const meta = meta_line(ctx, p);
  const desc_lines = show_desc ? wrap(ctx.measure, p.description!, "regular", t.desc, w, t.descLines) : [];
  const text_h =
    10 +
    title_lines.length * t.title * 1.22 +
    (meta ? t.meta * 1.6 : 0) +
    (desc_lines.length ? desc_lines.length * t.desc * 1.3 + 3 : 0) +
    (ctx.recipe.show.price && p.price !== null ? t.price * 1.5 : 0);
  const img_h = Math.max(40, h - text_h);
  const items: Item[] = [{ kind: "rect", x, y, w, h: img_h, color: CARD }];
  if (p.image) items.push({ kind: "image", src: { kind: "url", url: p.image }, x, y, w, h: img_h, fit: "contain", pad: Math.min(14, w * 0.06) });
  else items.push(...placeholder(ctx, p, x, y, w, img_h));
  let top = y + img_h + 8;
  const title = text_block(ctx, title_lines, x, top, "bold", t.title, INK, t.title * 1.22);
  items.push(...title.items);
  top = title.bottom;
  if (meta) {
    items.push({ kind: "text", text: wrap(ctx.measure, meta, "regular", t.meta, w, 1)[0] ?? "", x, y: top + t.meta * 1.3, font: "regular", size: t.meta, color: MUTED });
    top += t.meta * 1.6;
  }
  if (desc_lines.length) {
    const d = text_block(ctx, desc_lines, x, top + 2, "regular", t.desc, MUTED, t.desc * 1.3);
    items.push(...d.items);
    top = d.bottom + 3;
  }
  items.push(...price_items(ctx, p, x, top + t.price * 1.15, t.price));
  // The hotspot covers the picture, so its marker and "Add to cart" do not hide the name or price.
  return { items, hotspot: product_hotspot(ctx, p, x, y, w, img_h) };
}

/** The wide spotlight card: picture left, details right. */
function wide_card(ctx: Ctx, p: CatalogProduct, x: number, y: number, w: number, h: number, image_share: number, title_size: number): { items: Item[]; hotspot: PageHotspot } {
  const img_w = Math.round(w * image_share);
  const tx = x + img_w + 22;
  const tw = w - img_w - 22;
  const items: Item[] = [{ kind: "rect", x, y, w: img_w, h, color: CARD }];
  if (p.image) items.push({ kind: "image", src: { kind: "url", url: p.image }, x, y, w: img_w, h, fit: "contain", pad: 12 });
  else items.push(...placeholder(ctx, p, x, y, img_w, h));
  let top = y + 4;
  const meta = meta_line(ctx, p);
  if (meta) {
    items.push({ kind: "text", text: wrap(ctx.measure, meta.toUpperCase(), "bold", title_size * 0.5, tw, 1)[0] ?? "", x: tx, y: top + title_size * 0.5, font: "bold", size: title_size * 0.5, color: ctx.accent });
    top += title_size * 0.95;
  }
  const title = text_block(ctx, wrap(ctx.measure, p.title, "bold", title_size, tw, 3), tx, top, "bold", title_size, INK, title_size * 1.18);
  items.push(...title.items);
  top = title.bottom + 6;
  const price_h = ctx.recipe.show.price && p.price !== null ? title_size * 1.6 : 0;
  if (ctx.recipe.show.description && p.description) {
    const size = Math.max(8, title_size * 0.55);
    const room = Math.floor((y + h - price_h - top) / (size * 1.35));
    if (room > 0) {
      const d = text_block(ctx, wrap(ctx.measure, p.description, "regular", size, tw, Math.min(room, 10)), tx, top, "regular", size, MUTED, size * 1.35);
      items.push(...d.items);
      top = d.bottom + 4;
    }
  }
  items.push(...price_items(ctx, p, tx, Math.min(y + h - 4, top + title_size * 1.1), title_size * 0.95));
  return { items, hotspot: product_hotspot(ctx, p, x, y, img_w, h) };
}

/** Header (section name, catalog title) and footer (page number) of a products page. */
function chrome(ctx: Ctx, section_title: string, page_number: number): Item[] {
  const { W, H, M } = ctx;
  return [
    { kind: "text", text: wrap(ctx.measure, section_title.toUpperCase(), "bold", 8.5, (W - 2 * M) * 0.55, 1)[0] ?? "", x: M, y: M + 6, font: "bold", size: 8.5, color: ctx.accent },
    { kind: "text", text: wrap(ctx.measure, ctx.recipe.cover.title, "regular", 8.5, (W - 2 * M) * 0.4, 1)[0] ?? "", x: W - M, y: M + 6, font: "regular", size: 8.5, color: MUTED, align: "right" },
    { kind: "line", x1: M, y1: M + 14, x2: W - M, y2: M + 14, color: LINE, width: 0.8 },
    { kind: "text", text: String(page_number), x: W - M, y: H - M / 2 - 2, font: "bold", size: 8.5, color: INK, align: "right" },
    { kind: "text", text: wrap(ctx.measure, ctx.workspaceName, "regular", 8, W / 2, 1)[0] ?? "", x: M, y: H - M / 2 - 2, font: "regular", size: 8, color: FAINT },
  ];
}

/** Products pages of one section in its layout. */
function product_pages(ctx: Ctx, section: CatalogSection, products: CatalogProduct[], first_page: number): LaidPage[] {
  const { W, H, M } = ctx;
  const top = M + 30;
  const bottom = H - M - 6;
  const cw = W - 2 * M;
  const ch = bottom - top;
  const per: Record<CatalogLayout, number> = { grid4: 4, grid9: 9, hero: 5, list: 4 };
  const chunks: CatalogProduct[][] = [];
  for (let i = 0; i < products.length; i += per[section.layout]) chunks.push(products.slice(i, i + per[section.layout]));

  return chunks.map((chunk, n) => {
    const items: Item[] = chrome(ctx, section.title, first_page + n);
    const hotspots: PageHotspot[] = [];
    const add = (c: { items: Item[]; hotspot: PageHotspot }) => {
      items.push(...c.items);
      hotspots.push(c.hotspot);
    };
    const grid = (list: CatalogProduct[], cols: number, rows: number, x0: number, y0: number, w: number, h: number, gap: number, size: "lg" | "md" | "sm") => {
      const cell_w = (w - gap * (cols - 1)) / cols;
      const cell_h = (h - gap * (rows - 1)) / rows;
      list.forEach((p, i) => add(card(ctx, p, x0 + (i % cols) * (cell_w + gap), y0 + Math.floor(i / cols) * (cell_h + gap), cell_w, cell_h, size)));
    };

    switch (section.layout) {
      case "grid4":
        grid(chunk, 2, 2, M, top, cw, ch, 22, "lg");
        break;
      case "grid9":
        grid(chunk, 3, 3, M, top, cw, ch, 16, "sm");
        break;
      case "hero": {
        const hero_h = Math.round(ch * 0.4);
        add(wide_card(ctx, chunk[0], M, top, cw, hero_h, 0.52, 20));
        items.push({ kind: "line", x1: M, y1: top + hero_h + 14, x2: W - M, y2: top + hero_h + 14, color: LINE, width: 0.8 });
        grid(chunk.slice(1), 2, 2, M, top + hero_h + 30, cw, ch - hero_h - 30, 16, "sm");
        break;
      }
      case "list": {
        const gap = 18;
        const row_h = (ch - gap * 3) / 4;
        chunk.forEach((p, i) => {
          const y = top + i * (row_h + gap);
          add(wide_card(ctx, p, M, y, cw, row_h, 0.34, 13));
          if (i < chunk.length - 1) items.push({ kind: "line", x1: M, y1: y + row_h + gap / 2, x2: W - M, y2: y + row_h + gap / 2, color: LINE, width: 0.6 });
        });
        break;
      }
    }
    return { kind: "products", label: `${section.title} · ${n + 1} of ${chunks.length}`, items, hotspots };
  });
}

function cover_page(ctx: Ctx, products: CatalogProduct[]): LaidPage {
  const { W, H, M } = ctx;
  const img_h = Math.round(H * 0.6);
  const items: Item[] = [{ kind: "rect", x: 0, y: 0, w: W, h: H, color: ctx.accent }];
  if (ctx.coverImage) {
    items.push({ kind: "image", src: ctx.coverImage, x: 0, y: 0, w: W, h: img_h, fit: "cover" });
  } else {
    // A mosaic of the first products on a light background.
    items.push({ kind: "rect", x: 0, y: 0, w: W, h: img_h, color: CARD });
    const pics = products.filter((p) => p.image).slice(0, 4);
    if (!pics.length) {
      // No pictures at all: a large monogram of the title.
      const words = ctx.recipe.cover.title.split(/\s+/).filter(Boolean);
      const mono = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "C").slice(0, 2)).toUpperCase();
      items.push({ kind: "rect", x: 0, y: 0, w: W, h: img_h, color: mix(ctx.accent, WHITE, 0.9) });
      items.push({ kind: "text", text: mono, x: W / 2, y: img_h / 2 + img_h * 0.16, font: "bold", size: img_h * 0.46, color: mix(ctx.accent, WHITE, 0.72), align: "center" });
    }
    const gap = 10;
    const cols = pics.length > 1 ? 2 : 1;
    const rows = pics.length > 2 ? 2 : 1;
    const cw = (W - 2 * M - gap * (cols - 1)) / cols;
    const chh = (img_h - 2 * M - gap * (rows - 1)) / rows;
    pics.forEach((p, i) => {
      const x = M + (i % cols) * (cw + gap);
      const y = M + Math.floor(i / cols) * (chh + gap);
      items.push({ kind: "rect", x, y, w: cw, h: chh, color: WHITE }, { kind: "image", src: { kind: "url", url: p.image! }, x, y, w: cw, h: chh, fit: "contain", pad: 14 });
    });
  }
  let top = img_h + M * 0.9;
  const title = text_block(ctx, wrap(ctx.measure, ctx.recipe.cover.title, "bold", 32, W - 2 * M, 3), M, top, "bold", 32, WHITE, 36);
  items.push(...title.items);
  top = title.bottom + 8;
  if (ctx.recipe.cover.subtitle) {
    const sub = text_block(ctx, wrap(ctx.measure, ctx.recipe.cover.subtitle, "regular", 13, W - 2 * M, 3), M, top, "regular", 13, mix(ctx.accent, WHITE, 0.78), 18);
    items.push(...sub.items);
  }
  items.push(
    { kind: "line", x1: M, y1: H - M - 14, x2: M + 36, y2: H - M - 14, color: mix(ctx.accent, WHITE, 0.55), width: 2 },
    { kind: "text", text: wrap(ctx.measure, ctx.workspaceName, "bold", 11, W - 2 * M, 1)[0] ?? "", x: M, y: H - M + 2, font: "bold", size: 11, color: WHITE },
  );
  return { kind: "cover", label: "Cover", items, hotspots: [] };
}

function contents_page(ctx: Ctx, entries: { title: string; page: number; products: number }[]): LaidPage {
  const { W, M } = ctx;
  const items: Item[] = [
    { kind: "text", text: "Contents", x: M, y: M + 40, font: "bold", size: 30, color: INK },
    { kind: "line", x1: M, y1: M + 58, x2: M + 36, y2: M + 58, color: ctx.accent, width: 2 },
  ];
  const hotspots: PageHotspot[] = [];
  const row_h = Math.min(46, (ctx.H - M * 2 - 120) / Math.max(1, entries.length));
  entries.forEach((e, i) => {
    const y = M + 96 + i * row_h;
    const num = String(i + 1).padStart(2, "0");
    const title_w = W - 2 * M - 110;
    const size = row_h < 30 ? 11 : 14;
    items.push(
      { kind: "text", text: num, x: M, y, font: "bold", size, color: ctx.accent },
      { kind: "text", text: wrap(ctx.measure, e.title, "bold", size, title_w, 1)[0] ?? "", x: M + 36, y, font: "bold", size, color: INK },
      { kind: "text", text: String(e.page), x: W - M, y, font: "bold", size, color: INK, align: "right" },
      { kind: "line", x1: M, y1: y + row_h * 0.42, x2: W - M, y2: y + row_h * 0.42, color: LINE, width: 0.6 },
    );
    if (row_h >= 30) items.push({ kind: "text", text: `${e.products} product${e.products === 1 ? "" : "s"}`, x: M + 36, y: y + 14, font: "regular", size: 8.5, color: MUTED });
    hotspots.push({ x: M, y: y - size - 4, w: W - 2 * M, h: row_h * 0.42 + size + 2, action: { type: "page", page: e.page, label: e.title } });
  });
  return { kind: "contents", label: "Contents", items, hotspots };
}

function divider_page(ctx: Ctx, section: CatalogSection, index: number, products: CatalogProduct[]): LaidPage {
  const { W, H, M } = ctx;
  const items: Item[] = [
    { kind: "rect", x: 0, y: 0, w: W, h: H, color: ctx.accent },
    { kind: "text", text: String(index + 1).padStart(2, "0"), x: M, y: M + 70, font: "bold", size: 64, color: mix(ctx.accent, WHITE, 0.3) },
  ];
  let top = M + 110;
  const title = text_block(ctx, wrap(ctx.measure, section.title, "bold", 34, W - 2 * M, 3), M, top, "bold", 34, WHITE, 38);
  items.push(...title.items);
  top = title.bottom + 14;
  if (section.intro) {
    const intro = text_block(ctx, wrap(ctx.measure, section.intro, "regular", 12.5, Math.min(W - 2 * M, 420), 9), M, top, "regular", 12.5, mix(ctx.accent, WHITE, 0.82), 18);
    items.push(...intro.items);
  }
  // A strip of the section's first pictures.
  const pics = products.filter((p) => p.image).slice(0, 3);
  const hotspots: PageHotspot[] = [];
  if (pics.length) {
    const gap = 12;
    const size = Math.min((W - 2 * M - gap * 2) / 3, H * 0.24);
    const y = H - M - size;
    pics.forEach((p, i) => {
      const x = M + i * (size + gap);
      items.push({ kind: "rect", x, y, w: size, h: size, color: WHITE }, { kind: "image", src: { kind: "url", url: p.image! }, x, y, w: size, h: size, fit: "contain", pad: 10 });
      hotspots.push(product_hotspot(ctx, p, x, y, size, size));
    });
  }
  return { kind: "divider", label: section.title, items, hotspots };
}

function back_page(ctx: Ctx): LaidPage {
  const { W, H, M } = ctx;
  const back = ctx.recipe.backPage;
  const items: Item[] = [{ kind: "rect", x: 0, y: 0, w: W, h: H, color: ctx.accent }];
  const hotspots: PageHotspot[] = [];
  const text = back?.text || "Thank you for browsing.";
  const block = text_block(ctx, wrap(ctx.measure, text, "bold", 24, W - 2 * M, 5), W / 2, H * 0.38, "bold", 24, WHITE, 30, "center");
  items.push(...block.items);
  let top = block.bottom + 20;
  if (back?.url) {
    const label = back.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
    const shown = wrap(ctx.measure, label, "bold", 13, W - 2 * M - 40, 1)[0] ?? label;
    const w = ctx.measure(shown, "bold", 13) + 40;
    items.push(
      { kind: "rect", x: (W - w) / 2, y: top, w, h: 34, color: WHITE },
      { kind: "text", text: shown, x: W / 2, y: top + 21.5, font: "bold", size: 13, color: ctx.accent, align: "center" },
    );
    hotspots.push({ x: (W - w) / 2, y: top, w, h: 34, action: { type: "link", url: back.url, label: "Shop online" } });
    top += 34;
  }
  items.push({ kind: "text", text: wrap(ctx.measure, ctx.workspaceName, "regular", 10, W - 2 * M, 1)[0] ?? "", x: W / 2, y: H - M, font: "regular", size: 10, color: mix(ctx.accent, WHITE, 0.7), align: "center" });
  return { kind: "back", label: "Back cover", items, hotspots };
}

/** Lays out the whole catalog. */
export function layout_catalog(input: LayoutInput): CatalogLayoutResult {
  const size = PAGE_SIZE_POINTS[input.recipe.pageSize];
  const ctx: Ctx = { ...input, W: size.w, H: size.h, M: size.w < 650 ? 40 : 48, accent: input.recipe.accentColor };
  const warnings: string[] = [];
  const filled = input.sections.filter((s) => {
    if (s.products.length === 0) warnings.push(`"${s.section.title}" has no products, so it was left out.`);
    return s.products.length > 0;
  });

  const pages: LaidPage[] = [cover_page(ctx, filled.flatMap((s) => s.products))];
  const with_contents = input.recipe.contentsPage && filled.length >= 2;
  if (with_contents) pages.push({ kind: "contents", label: "Contents", items: [], hotspots: [] }); // filled in below

  const toc: TocEntry[] = [];
  const entries: { title: string; page: number; products: number }[] = [];
  filled.forEach(({ section, products }, i) => {
    const start = pages.length + 1;
    if (input.recipe.dividers) pages.push(divider_page(ctx, section, i, products));
    pages.push(...product_pages(ctx, section, products, pages.length + 1));
    toc.push({ id: section.id.slice(0, 64), title: section.title, page: start, level: 0 });
    entries.push({ title: section.title, page: start, products: products.length });
  });
  if (with_contents) {
    pages[1] = contents_page(ctx, entries);
    toc.unshift({ id: "contents", title: "Contents", page: 2, level: 0 });
  }
  pages.push(back_page(ctx));

  return {
    width: size.w,
    height: size.h,
    pages,
    toc,
    counts: input.sections.map((s) => ({ sectionId: s.section.id, products: s.products.length })),
    warnings,
  };
}
