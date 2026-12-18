"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/** Live content-box size of an element (ResizeObserver). */
export function useElementSize(ref: RefObject<HTMLElement | null>, initial = { w: 800, h: 600 }) {
  const [size, set_size] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => set_size({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}
