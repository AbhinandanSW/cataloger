"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { to_spreads } from "@/common/geometry";
import type { PageEffect } from "@/types/settings";

/** How long the "Page flip" effect draws the turning page. */
const TURN_MS = 650;

/**
 * Which pages are on screen and how to move between them. Spreads follow the view mode:
 * one page at a time, or booklet spreads (1, 2–3, 4–5 …).
 */
export function usePageNavigation(page_count: number, initial_page: number, mode: "single" | "double", effect: PageEffect) {
  const spreads = useMemo(() => to_spreads(page_count, mode === "double" ? "booklet" : "single"), [page_count, mode]);
  const [page, set_page] = useState(() => Math.min(Math.max(1, initial_page), page_count));
  const [direction, set_direction] = useState<1 | -1>(1);
  /** The spread being turned away from, while the "Page flip" effect draws it. */
  const [turn, set_turn] = useState<{ from: number[]; dir: 1 | -1 } | null>(null);

  const spread_index = Math.max(0, spreads.findIndex((spread) => spread.includes(page)));
  const spread = useMemo(() => spreads[spread_index] ?? [1], [spreads, spread_index]);

  const go_to = useCallback(
    (target: number) => {
      const next_page = Math.min(Math.max(1, target), page_count);
      const dir = next_page >= page ? 1 : -1;
      set_direction(dir);
      set_page(next_page);

      const animate = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (effect === "flip" && animate && !spread.includes(next_page)) set_turn({ from: spread, dir });
    },
    [page, page_count, effect, spread],
  );

  useEffect(() => {
    if (!turn) return;
    const timer = setTimeout(() => set_turn(null), TURN_MS);
    return () => clearTimeout(timer);
  }, [turn]);

  const previous_spread = spreads[spread_index - 1];
  const next_spread = spreads[spread_index + 1];

  return {
    spreads,
    spreadIndex: spread_index,
    spread,
    /** The spreads beside this one, to load ahead. */
    nearbyPages: [...(previous_spread ?? []), ...spread, ...(next_spread ?? [])],
    page,
    direction,
    turn,
    goTo: go_to,
    prev: () => previous_spread && go_to(previous_spread[0]),
    next: () => next_spread && go_to(next_spread[0]),
    canPrev: Boolean(previous_spread),
    canNext: Boolean(next_spread),
  };
}
