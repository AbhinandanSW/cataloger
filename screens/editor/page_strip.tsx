"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/common/cn";
import { toSpreads } from "@/common/geometry";
import { useEditorStore } from "@/stores/use_editor_store";
import { useHorizontalWindow } from "@/hooks/use_windowing";
import type { PublicationLayout } from "@/types/enums";
import { Button } from "@/ui";

/** Width of one thumbnail tile (88px) plus the gap after it (8px). */
const STRIP_STRIDE = 96;
/** Thumbnail height in px. */
const THUMB_H = 58;

const label_of = (spread: number[]) => (spread.length > 1 ? `${spread[0]}–${spread[1]}` : `${spread[0]}`);

/**
 * Thumbnails of every page or spread along the bottom of the editor. Only the thumbnails
 * in view are rendered, so long catalogs stay smooth.
 */
export function PageStrip({ layout }: { layout: PublicationLayout }) {
  const pages = useEditorStore((state) => state.pages);
  const spread_index = useEditorStore((state) => state.spread);
  const set_spread = useEditorStore((state) => state.setSpread);
  const overlays = useEditorStore((state) => state.overlays);
  const spreads = useMemo(() => toSpreads(pages.length, layout), [pages.length, layout]);
  const list_ref = useRef<HTMLDivElement>(null);
  const { start, end, reveal } = useHorizontalWindow(list_ref, spreads.length, STRIP_STRIDE);

  useEffect(() => reveal(spread_index), [spread_index, reveal]);

  return (
    <div className="flex flex-none items-center gap-3.5 border-t border-line bg-surface px-3.5 py-2.5">
      <div ref={list_ref} className="min-w-0 flex-1 overflow-x-auto pb-0.5 [scrollbar-width:thin]">
        <div className="box-border flex gap-2" style={{ width: spreads.length * STRIP_STRIDE, paddingLeft: start * STRIP_STRIDE }}>
          {spreads.slice(start, end).map((spread, offset) => {
            const index = start + offset;
            const on = index === spread_index;
            const count = spread.reduce((sum, page) => sum + (overlays[page]?.items.length ?? 0), 0);
            return (
              <button
                key={index}
                type="button"
                onClick={() => set_spread(index)}
                aria-label={`Pages ${label_of(spread)}${count ? `, ${count} hotspots` : ""}`}
                aria-current={on}
                className="group box-border flex w-[88px] flex-none cursor-pointer flex-col items-center gap-[5px] rounded-[10px] border-0 bg-transparent px-1 py-[5px] hover:bg-surface-2"
              >
                <span className={cn("flex h-[58px] overflow-hidden rounded-[3px] bg-white shadow-[0_1px_4px_rgba(16,48,42,0.18)]", on && "outline-2 outline-offset-2 outline-accent")}>
                  {spread.map((number) => {
                    const page = pages[number - 1];
                    if (!page?.images) return null;
                    const width = Math.round((THUMB_H * page.width) / page.height);
                    // Sized before it loads: a lazy image with no width never loads.
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our own API
                    return <img key={number} src={page.images.thumb} alt="" loading="lazy" width={width} height={THUMB_H} style={{ width }} className="block h-[58px] max-w-[41px] bg-[#f1f1ef] object-cover" />;
                  })}
                </span>
                <span className={cn("flex items-center gap-1 text-2xs tabular-nums", on ? "font-semibold text-accent" : "text-muted")}>
                  {label_of(spread)}
                  {count > 0 && <em className="min-w-4 rounded-full bg-mint px-[5px] text-center text-[10px] leading-4 text-white not-italic">{count}</em>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center gap-2 text-[12.5px] font-medium whitespace-nowrap tabular-nums">
        <Button size="sm" onClick={() => set_spread(Math.max(0, spread_index - 1))} disabled={spread_index === 0} aria-label="Previous pages">
          <ChevronLeft size={16} strokeWidth={2} />
        </Button>
        <span>
          {spreads[spread_index] ? label_of(spreads[spread_index]) : ""} / {pages.length}
        </span>
        <Button size="sm" onClick={() => set_spread(Math.min(spreads.length - 1, spread_index + 1))} disabled={spread_index >= spreads.length - 1} aria-label="Next pages">
          <ChevronRight size={16} strokeWidth={2} />
        </Button>
      </div>
    </div>
  );
}
