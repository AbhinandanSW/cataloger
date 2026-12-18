import type { CSSProperties } from "react";
import type { PageImages } from "@/types/api";
import { PAGE_IMAGE_SIZES, type PublicationLayout } from "@/types/enums";
import type { RectShape } from "@/types/overlay";

/** Helpers for pages, spreads and hotspot rects in normalized page coordinates (0..1). */

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Keeps a rect fully inside the page and at least `min` wide/high. */
export function normalize_rect(r: RectShape, min = 0.005): RectShape {
  const w = Math.max(min, Math.min(1, Math.abs(r.w)));
  const h = Math.max(min, Math.min(1, Math.abs(r.h)));
  const x = clamp01(Math.min(r.x, 1 - w));
  const y = clamp01(Math.min(r.y, 1 - h));
  return { kind: "rect", x, y, w, h };
}

/** Rect from two drag points (any direction), in normalized coords. */
export function rect_from_points(ax: number, ay: number, bx: number, by: number): RectShape {
  return normalize_rect({
    kind: "rect",
    x: Math.min(ax, bx),
    y: Math.min(ay, by),
    w: Math.abs(bx - ax),
    h: Math.abs(by - ay),
  });
}

/** Pointer position inside an element -> normalized coords. */
export function to_normalized(client_x: number, client_y: number, box: DOMRect) {
  return { x: clamp01((client_x - box.left) / box.width), y: clamp01((client_y - box.top) / box.height) };
}

/** Absolute-position style for a hotspot rect inside its page. */
export const rect_style = (r: RectShape): CSSProperties => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.w * 100}%`,
  height: `${r.h * 100}%`,
});

/**
 * Groups page numbers into what is shown side by side.
 * Booklet: cover alone, then pairs (2-3, 4-5 …), last page alone if even count.
 */
export function to_spreads(page_count: number, layout: PublicationLayout): number[][] {
  if (page_count <= 0) return [];
  if (layout === "single") return Array.from({ length: page_count }, (_, i) => [i + 1]);
  const spreads: number[][] = [[1]];
  for (let p = 2; p <= page_count; p += 2) {
    spreads.push(p + 1 <= page_count ? [p, p + 1] : [p]);
  }
  return spreads;
}

/** "4–5" or "1". */
export const spread_label = (spread: number[]) => spread.join("–");

/** Page height (px) that fits the pages of a spread side by side inside a box. */
export function fit_spread_height(
  pages: { width: number; height: number }[],
  box: { w: number; h: number },
  pad: number,
  min = 100,
): number {
  const total_aspect = pages.reduce((sum, p) => sum + p.width / p.height, 0) || 1;
  return Math.max(min, Math.min(box.h - pad, (box.w - pad) / total_aspect));
}

/** Smallest rendered size that is at least as tall as the page shows on this screen. */
export function pick_page_image(images: PageImages, css_height: number, dpr = 1): string {
  const needed = css_height * dpr;
  if (needed <= PAGE_IMAGE_SIZES.md) return images.md;
  if (needed <= PAGE_IMAGE_SIZES.lg) return images.lg;
  return images.xl;
}
