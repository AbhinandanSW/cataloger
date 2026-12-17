import type { CSSProperties } from "react";
import type { PageImages } from "@/types/api";
import { PAGE_IMAGE_SIZES, type PublicationLayout } from "@/types/enums";
import type { RectShape } from "@/types/overlay";

/** Helpers for pages, spreads and hotspot rects in normalized page coordinates (0..1). */

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Keeps a rect fully inside the page and at least `min` wide/high. */
export function normalizeRect(r: RectShape, min = 0.005): RectShape {
  const w = Math.max(min, Math.min(1, Math.abs(r.w)));
  const h = Math.max(min, Math.min(1, Math.abs(r.h)));
  const x = clamp01(Math.min(r.x, 1 - w));
  const y = clamp01(Math.min(r.y, 1 - h));
  return { kind: "rect", x, y, w, h };
}

/** Rect from two drag points (any direction), in normalized coords. */
export function rectFromPoints(ax: number, ay: number, bx: number, by: number): RectShape {
  return normalizeRect({
    kind: "rect",
    x: Math.min(ax, bx),
    y: Math.min(ay, by),
    w: Math.abs(bx - ax),
    h: Math.abs(by - ay),
  });
}

/** Pointer position inside an element -> normalized coords. */
export function toNormalized(clientX: number, clientY: number, box: DOMRect) {
  return { x: clamp01((clientX - box.left) / box.width), y: clamp01((clientY - box.top) / box.height) };
}

/** Absolute-position style for a hotspot rect inside its page. */
export const rectStyle = (r: RectShape): CSSProperties => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.w * 100}%`,
  height: `${r.h * 100}%`,
});

/**
 * Groups page numbers into what is shown side by side.
 * Booklet: cover alone, then pairs (2-3, 4-5 …), last page alone if even count.
 */
export function toSpreads(pageCount: number, layout: PublicationLayout): number[][] {
  if (pageCount <= 0) return [];
  if (layout === "single") return Array.from({ length: pageCount }, (_, i) => [i + 1]);
  const spreads: number[][] = [[1]];
  for (let p = 2; p <= pageCount; p += 2) {
    spreads.push(p + 1 <= pageCount ? [p, p + 1] : [p]);
  }
  return spreads;
}

/** "4–5" or "1". */
export const spreadLabel = (spread: number[]) => spread.join("–");

/** Page height (px) that fits the pages of a spread side by side inside a box. */
export function fitSpreadHeight(
  pages: { width: number; height: number }[],
  box: { w: number; h: number },
  pad: number,
  min = 100,
): number {
  const totalAspect = pages.reduce((sum, p) => sum + p.width / p.height, 0) || 1;
  return Math.max(min, Math.min(box.h - pad, (box.w - pad) / totalAspect));
}

/** Smallest rendered size that is at least as tall as the page shows on this screen. */
export function pickPageImage(images: PageImages, cssHeight: number, dpr = 1): string {
  const needed = cssHeight * dpr;
  if (needed <= PAGE_IMAGE_SIZES.md) return images.md;
  if (needed <= PAGE_IMAGE_SIZES.lg) return images.lg;
  return images.xl;
}
