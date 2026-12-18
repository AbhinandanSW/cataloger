"use client";

import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

/**
 * Render only what is on screen ("windowing"), so lists of 1,000+ pages stay fast.
 * Both helpers assume items of a fixed size and return the index range to render;
 * the caller pads the rest with spacers so the scrollbar stays honest.
 */

/** Vertical list (editor page list): items `stride` px apart in a scrolling container. */
export function useVerticalWindow(ref: RefObject<HTMLElement | null>, count: number, stride: number, overscan = 6) {
  const [view, set_view] = useState({ top: 0, height: 900 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => set_view({ top: el.scrollTop, height: el.clientHeight });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [ref]);
  const start = Math.max(0, Math.floor(view.top / stride) - overscan);
  const end = Math.min(count, Math.ceil((view.top + view.height) / stride) + overscan);
  /** Scrolls so item `i` is visible (centred when it was off screen). */
  const reveal = useCallback(
    (i: number) => {
      const el = ref.current;
      if (!el) return;
      const y = i * stride;
      if (y < el.scrollTop || y + stride > el.scrollTop + el.clientHeight) el.scrollTop = y - (el.clientHeight - stride) / 2;
    },
    [ref, stride],
  );
  return { start, end, reveal };
}

/** The nearest ancestor that scrolls vertically, or null for the window. */
export function scroll_parent(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

/**
 * Grid of fixed-height cards inside a page that scrolls (page manager). Columns follow the
 * grid's width (`minColumn` px plus `gap`); returns the columns and the rows on screen.
 */
export function useGridWindow(
  ref: RefObject<HTMLElement | null>,
  count: number,
  opts: { minColumn: number; columnGap: number; rowStride: number; padX: number; overscanRows?: number },
) {
  const { minColumn, columnGap, rowStride, padX, overscanRows = 3 } = opts;
  const [state, set_state] = useState({ width: 1000, top: 0, viewport: 900 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let scroller: HTMLElement | null = null;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const view_top = scroller ? scroller.getBoundingClientRect().top : 0;
      const viewport = scroller ? scroller.clientHeight : window.innerHeight;
      set_state({ width: el.clientWidth, top: rect.top - view_top, viewport });
    };
    // The scrolling ancestor may only start scrolling once content is there; look again on resize.
    const attach = () => {
      const next = scroll_parent(el);
      if (next === scroller) return;
      (scroller ?? window).removeEventListener("scroll", update);
      scroller = next;
      (scroller ?? window).addEventListener("scroll", update, { passive: true });
    };
    attach();
    update();
    const ro = new ResizeObserver(() => {
      attach();
      update();
    });
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      (scroller ?? window).removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      ro.disconnect();
    };
  }, [ref]);

  const columns = Math.max(1, Math.floor((state.width - padX + columnGap) / (minColumn + columnGap)));
  const rows = Math.ceil(count / columns);
  // state.top < 0 once the grid's top has scrolled past the top of the view.
  const first_row = Math.max(0, Math.floor(-state.top / rowStride) - overscanRows);
  const last_row = Math.min(rows, Math.ceil((state.viewport - state.top) / rowStride) + overscanRows);
  return {
    columns,
    start: Math.min(count, first_row * columns),
    end: Math.min(count, last_row * columns),
    padTop: first_row * rowStride,
    padBottom: Math.max(0, rows - last_row) * rowStride,
  };
}
