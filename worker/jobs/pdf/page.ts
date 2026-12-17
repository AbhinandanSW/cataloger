import sharp from "sharp";
import type { DetectOptions } from "@/types/api";
import type { PageImageSize, PageSplit } from "@/types/enums";
import type { Hotspot } from "@/types/overlay";
import type { PageImageKeys } from "@/types/settings";
import { PAGE_IMAGE_SIZES } from "../../../types/enums.ts";
import { putFile } from "../../../server/services/storage.ts";
import {
  detectPage,
  parseHotspotAnnotation,
  type FoundAnnotation,
  type FoundLink,
  type PageInput,
  type ProductIndex,
  type Rect,
} from "../hotspots/detect.ts";

/**
 * Everything done to ONE PDF page during conversion: render, write the WebP sizes, read text,
 * detect hotspots. Runs in the job's own thread or in a worker thread (pdfPageWorker.ts), so
 * this file may only import other files by relative path with a .ts extension, and "@/..."
 * paths only with `import type` (worker threads run TypeScript without a bundler).
 */

export type Mupdf = typeof import("mupdf");
export type DocLike = InstanceType<Mupdf["Document"]>;
export type PageLike = ReturnType<DocLike["loadPage"]>;
type StextLike = ReturnType<PageLike["toStructuredText"]>;

// ---- reading (text, links, image positions) -----------------------------------

export function safeLinks(doc: DocLike, page: PageLike): FoundLink[] {
  try {
    return page.getLinks().map((l) => {
      const rect = l.getBounds() as Rect;
      if (l.isExternal()) return { rect, uri: l.getURI(), targetPage: null };
      let target = -1;
      try {
        target = doc.resolveLink(l);
      } catch {}
      return { rect, uri: null, targetPage: target >= 0 ? target : null };
    });
  } catch {
    return [];
  }
}

/** PDF comments that are not hotspot instructions keep showing on the page. */
const NOT_COMMENTS = new Set(["Link", "Popup", "Widget"]);

/**
 * Comments on the page whose text is hotspot JSON (see parseHotspotAnnotation). With
 * `remove`, they are also taken off the page (in memory only), so the designer's boxes and
 * notes do not show up in the page images.
 */
export function readHotspotAnnotations(page: PageLike, remove: boolean): FoundAnnotation[] {
  const pdfPage = page as PageLike & {
    getAnnotations?: () => { getType(): string; getContents(): string; getRect(): number[] }[];
    deleteAnnotation?: (a: unknown) => void;
  };
  if (typeof pdfPage.getAnnotations !== "function") return [];
  const found: FoundAnnotation[] = [];
  try {
    // A copy: deleteAnnotation edits the list mupdf returned, which would skip the next one.
    for (const annot of [...pdfPage.getAnnotations()]) {
      if (NOT_COMMENTS.has(annot.getType())) continue;
      const contents = annot.getContents() ?? "";
      if (!contents.includes("{") || !parseHotspotAnnotation(contents)) continue;
      found.push({ rect: annot.getRect() as Rect, contents });
      if (remove) pdfPage.deleteAnnotation?.(annot);
    }
  } catch {
    // A damaged annotation list: carry on without annotation hotspots.
  }
  return found;
}

/** Text, image positions and a search function for one PDF page. */
export type PageReading = Omit<PageInput, "pageNumber" | "split"> & { destroy: () => void };

/** `annotations`: already read (and removed) by the caller; otherwise read here. */
export function readPage(doc: DocLike, page: PageLike, withLinks: boolean, annotations?: FoundAnnotation[]): PageReading {
  const bounds = page.getBounds() as Rect;
  let st: StextLike | null = null;
  let text = "";
  let imageBoxes: Rect[] = [];
  try {
    st = page.toStructuredText("preserve-whitespace,preserve-images");
    text = st.asText();
    const blocks = (JSON.parse(st.asJSON()) as { blocks: { type: string; bbox: { x: number; y: number; w: number; h: number } }[] }).blocks;
    imageBoxes = blocks.filter((b) => b.type === "image").map(({ bbox: b }) => [b.x, b.y, b.x + b.w, b.y + b.h] as Rect);
  } catch {
    // Text could not be extracted (broken or scanned page): nothing to detect.
  }
  const stext = st;
  return {
    bounds,
    text,
    imageBoxes,
    annotations: annotations ?? readHotspotAnnotations(page, false),
    links: withLinks ? safeLinks(doc, page) : [],
    search: (needle) => {
      if (!stext || !needle) return [];
      try {
        // Each hit is a list of quads (one per line it spans); use its bounding rect.
        return (stext.search(needle, undefined as unknown as number) as unknown as number[][][]).map((quads) => {
          const xs = quads.flatMap((q) => [q[0], q[2], q[4], q[6]]);
          const ys = quads.flatMap((q) => [q[1], q[3], q[5], q[7]]);
          return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as Rect;
        });
      } catch {
        return [];
      }
    },
    destroy: () => stext?.destroy(),
  };
}

/** Hotspots for one output page (whole page or one half of a spread). */
export function detectForOutput(reading: PageReading, pageNumber: number, split: PageSplit, opts: DetectOptions, products?: ProductIndex): Hotspot[] {
  return detectPage({ ...reading, pageNumber, split }, opts, products);
}

// ---- rendering ----------------------------------------------------------------

/** One rendered page as raw RGB pixels (no PNG encode/decode round trip). */
type Rendered = { pixels: Buffer; width: number; height: number; channels: 3 };

export function renderPixels(mupdf: Mupdf, page: PageLike, scale: number): Rendered {
  const pix = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
  try {
    const width = pix.getWidth();
    const height = pix.getHeight();
    const stride = pix.getStride();
    const src = pix.getPixels(); // view into WASM memory: copy before destroy()
    let pixels: Buffer;
    if (stride === width * 3) {
      pixels = Buffer.from(src);
    } else {
      pixels = Buffer.alloc(width * height * 3);
      for (let y = 0; y < height; y++) pixels.set(src.subarray(y * stride, y * stride + width * 3), y * width * 3);
    }
    return { pixels, width, height, channels: 3 };
  } finally {
    pix.destroy();
  }
}

/** Crops (for spread halves) once, then writes all sizes from one decoded pipeline in parallel. */
export async function writePageImages(r: Rendered, split: PageSplit, keyBase: string): Promise<PageImageKeys> {
  let base = sharp(r.pixels, { raw: { width: r.width, height: r.height, channels: r.channels } });
  if (split !== "full") {
    const half = Math.floor(r.width / 2);
    base = base.extract({ left: split === "left" ? 0 : half, top: 0, width: half, height: r.height });
  }
  const entries = await Promise.all(
    (Object.entries(PAGE_IMAGE_SIZES) as [PageImageSize, number][]).map(async ([size, px]) => {
      const key = `${keyBase}-${size}.webp`;
      const buf = await base
        .clone()
        .resize({ width: px, height: px, fit: "inside", withoutEnlargement: true })
        .webp({ quality: size === "thumb" ? 70 : 82 })
        .toBuffer();
      await putFile(key, buf);
      return [size, key] as const;
    }),
  );
  return Object.fromEntries(entries) as PageImageKeys;
}

// ---- one PDF page, start to finish ---------------------------------------------

/** One output page to produce from a PDF page (the whole page, or one half of a spread). */
export type OutputTask = {
  /** Running number of the output page within this conversion (1-based); names its files. */
  n: number;
  /** Page number it will have in the publication (for hotspot ids and page jumps). */
  finalNumber: number;
  split: PageSplit;
  width: number;
  height: number;
  /** false when the page keeps hotspots it already has (replace PDF). */
  detect: boolean;
};
export type PageTask = { src: number; outputs: OutputTask[] };
export type OutputResult = { n: number; keys: PageImageKeys; text: string | null; items: Hotspot[] };
export type PageResult = { src: number; outputs: OutputResult[] };

export type PageContext = {
  mupdf: Mupdf;
  doc: DocLike;
  /** Files go to `${prefix}/${n}-<size>.webp`. */
  prefix: string;
  detect: DetectOptions;
  products?: ProductIndex;
  /** Added to page-jump targets (pages of an inserted PDF point at that PDF's own pages). */
  pageOffset: number;
};

export async function processPage(ctx: PageContext, task: PageTask): Promise<PageResult> {
  const { mupdf, doc } = ctx;
  const page = doc.loadPage(task.src);
  try {
    // Hotspot annotations are instructions, not content: take them off before rendering.
    const annotations = readHotspotAnnotations(page, true);
    // Scale so the longest edge of each OUTPUT page (half a spread when split) is xl px.
    const first = task.outputs[0];
    const rendered = renderPixels(mupdf, page, PAGE_IMAGE_SIZES.xl / Math.max(first.width, first.height));
    const reading = readPage(doc, page, ctx.detect.links, annotations);
    try {
      const text = reading.text.trim().slice(0, 20_000) || null;
      const outputs: OutputResult[] = [];
      for (const out of task.outputs) {
        const keys = await writePageImages(rendered, out.split, `${ctx.prefix}/${out.n}`);
        let items: Hotspot[] = [];
        if (out.detect) {
          items = detectForOutput(reading, out.finalNumber, out.split, ctx.detect, ctx.products);
          if (ctx.pageOffset) {
            items = items.map((h) => (h.action.type === "page" ? { ...h, action: { ...h.action, page: h.action.page + ctx.pageOffset } } : h));
          }
        }
        outputs.push({ n: out.n, keys, text, items });
      }
      return { src: task.src, outputs };
    } finally {
      reading.destroy();
    }
  } finally {
    page.destroy();
  }
}
