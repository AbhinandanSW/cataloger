import type { CatalogLayoutResult, FontName, Item, LaidPage, Measure, PageHotspot } from "./layout";
import type { ImageLoader, LoadedImage } from "./images";

/**
 * Draws a laid-out catalog into a PDF with mupdf: shapes, pictures and real text (so the
 * reader's search works). Each hotspot is added as a hidden comment holding hotspot JSON,
 * the format the PDF conversion already turns into hotspots (worker/jobs/hotspots/detect.ts),
 * so generated catalogs arrive in the editor with their product, page and link hotspots.
 * Fonts are the built-in Helvetica (Latin scripts). SERVER ONLY.
 */

type Mupdf = typeof import("mupdf");
let mupdf_promise: Promise<Mupdf> | null = null;
const load_mupdf = () => (mupdf_promise ??= import("mupdf"));

const FONT_NAMES: Record<FontName, string> = { regular: "Helvetica", bold: "Helvetica-Bold" };

/** Text widths in the built-in fonts, for wrapping (results cached per character). */
export async function create_measure(): Promise<Measure> {
  const mupdf = await load_mupdf();
  const fonts = { regular: new mupdf.Font(FONT_NAMES.regular), bold: new mupdf.Font(FONT_NAMES.bold) };
  const widths = { regular: new Map<number, number>(), bold: new Map<number, number>() };
  return (text, font, size) => {
    let w = 0;
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      let adv = widths[font].get(cp);
      if (adv === undefined) {
        adv = fonts[font].advanceGlyph(fonts[font].encodeCharacter(cp), 0);
        widths[font].set(cp, adv);
      }
      w += adv;
    }
    return w * size;
  };
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** Where a picture goes inside its box: fitted whole (contain) or filling it (cover, clipped). */
export function place_image(img: { width: number; height: number }, box: { x: number; y: number; w: number; h: number; pad?: number }, fit: "contain" | "cover") {
  const pad = fit === "contain" ? (box.pad ?? 0) : 0;
  const bw = box.w - 2 * pad;
  const bh = box.h - 2 * pad;
  const scale = fit === "contain" ? Math.min(bw / img.width, bh / img.height) : Math.max(bw / img.width, bh / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  return { x: box.x + pad + (bw - w) / 2, y: box.y + pad + (bh - h) / 2, w, h };
}

/** The hotspot JSON a comment carries (see parseHotspotAnnotation). */
export function hotspot_json(h: PageHotspot): string {
  const a = h.action;
  if (a.type === "product") return JSON.stringify({ type: "product", sku: a.skus, label: a.label, open: "overlay", ...(a.quickAdd ? { quickAdd: true } : {}) });
  if (a.type === "page") return JSON.stringify({ type: "page", page: a.page, label: a.label, icon: false });
  return JSON.stringify({ type: "link", url: a.url, label: a.label, icon: false });
}

/**
 * Renders pages to a PDF. `only` renders just those page indexes (for previews); hotspots
 * are added unless `hotspots` is false.
 */
export async function render_catalog_pdf(
  layout: CatalogLayoutResult,
  load_image: ImageLoader,
  { only, hotspots = true }: { only?: number[]; hotspots?: boolean } = {},
): Promise<Uint8Array> {
  const mupdf = await load_mupdf();
  const pages: LaidPage[] = only ? only.map((i) => layout.pages[i]).filter(Boolean) : layout.pages;

  // Load every picture first, a few at a time.
  const images = new Map<string, LoadedImage | null>();
  const key_of = (it: Extract<Item, { kind: "image" }>) => (it.src.kind === "url" ? `u:${it.src.url}` : `a:${it.src.assetId}`);
  const wanted = new Map<string, Extract<Item, { kind: "image" }>>();
  for (const p of pages) for (const it of p.items) if (it.kind === "image") wanted.set(key_of(it), it);
  const queue = [...wanted.entries()];
  await Promise.all(
    Array.from({ length: Math.min(6, queue.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) images.set(next[0], await load_image(next[1].src).catch(() => null));
    }),
  );

  const fonts = { regular: new mupdf.Font(FONT_NAMES.regular), bold: new mupdf.Font(FONT_NAMES.bold) };
  const mupdf_images = new Map<string, InstanceType<Mupdf["Image"]>>();
  const cs = mupdf.ColorSpace.DeviceRGB;
  const identity = mupdf.Matrix.identity;
  const out = new mupdf.Buffer();
  const writer = new mupdf.DocumentWriter(out, "pdf", "");

  for (const page of pages) {
    const dev = writer.beginPage([0, 0, layout.width, layout.height]);
    for (const it of page.items) {
      switch (it.kind) {
        case "rect": {
          const path = new mupdf.Path();
          path.rect(it.x, it.y, it.x + it.w, it.y + it.h);
          dev.fillPath(path, false, identity, cs, rgb(it.color), 1);
          break;
        }
        case "line": {
          const path = new mupdf.Path();
          path.moveTo(it.x1, it.y1);
          path.lineTo(it.x2, it.y2);
          const stroke = new mupdf.StrokeState({ lineCap: "Butt", lineJoin: "Miter", lineWidth: it.width, miterLimit: 10 });
          dev.strokePath(path, stroke, identity, cs, rgb(it.color), 1);
          break;
        }
        case "image": {
          const key = key_of(it);
          const img = images.get(key);
          if (!img) break; // the light box under it stays as a placeholder
          let mi = mupdf_images.get(key);
          if (!mi) {
            mi = new mupdf.Image(img.data);
            mupdf_images.set(key, mi);
          }
          const r = place_image(img, it, it.fit);
          const clip = it.fit === "cover";
          if (clip) {
            const path = new mupdf.Path();
            path.rect(it.x, it.y, it.x + it.w, it.y + it.h);
            dev.clipPath(path, false, identity);
          }
          dev.fillImage(mi, [r.w, 0, 0, r.h, r.x, r.y], 1);
          if (clip) dev.popClip();
          break;
        }
        case "text": {
          if (!it.text) break;
          const text = new mupdf.Text();
          const width = it.align && it.align !== "left" ? width_of(fonts[it.font], it.text) * it.size : 0;
          const x = it.align === "right" ? it.x - width : it.align === "center" ? it.x - width / 2 : it.x;
          text.showString(fonts[it.font], [it.size, 0, 0, -it.size, x, it.y], it.text);
          dev.fillText(text, identity, cs, rgb(it.color), 1);
          break;
        }
      }
    }
    writer.endPage();
  }
  writer.close();
  // Copies: mupdf's arrays point into its own memory, which can move or be freed later.
  const pdf_bytes = out.asUint8Array().slice();
  if (!hotspots || pages.every((p) => p.hotspots.length === 0)) return pdf_bytes;

  // Hotspots as hidden comments with hotspot JSON.
  const doc = mupdf.Document.openDocument(pdf_bytes, "application/pdf").asPDF()!;
  pages.forEach((page, i) => {
    if (!page.hotspots.length) return;
    const pdf_page = doc.loadPage(i) as InstanceType<Mupdf["PDFPage"]>;
    for (const h of page.hotspots) {
      const annot = pdf_page.createAnnotation("Square");
      annot.setRect([h.x, h.y, h.x + h.w, h.y + h.h]);
      annot.setContents(hotspot_json(h));
      annot.setBorderWidth(0);
      annot.setFlags(2); // hidden in other PDF viewers
    }
    pdf_page.update();
  });
  return doc.saveToBuffer("compress").asUint8Array().slice();
}

function width_of(font: InstanceType<Mupdf["Font"]>, s: string) {
  let w = 0;
  for (const ch of s) w += font.advanceGlyph(font.encodeCharacter(ch.codePointAt(0)!), 0);
  return w;
}

/** One page of a PDF as PNG, `width` pixels wide (for previews). */
export async function pdf_page_png(pdf: Uint8Array, index: number, width: number): Promise<Buffer> {
  const mupdf = await load_mupdf();
  const doc = mupdf.Document.openDocument(pdf, "application/pdf");
  const page = doc.loadPage(index);
  const [x0, , x1] = page.getBounds();
  const s = width / (x1 - x0);
  const pix = page.toPixmap([s, 0, 0, s, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
  return Buffer.from(pix.asPNG());
}
