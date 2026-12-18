"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/common/cn";
import { to_spreads } from "@/common/geometry";
import { useEditorStore } from "@/stores/use_editor_store";
import { useVerticalWindow } from "@/hooks/use_windowing";
import type { PublicationLayout } from "@/types/enums";

/** Height of one tile (thumbnail, label and gap). */
const STRIDE = 104;
/** Thumbnail height in px. */
const THUMB_H = 70;
/** Widest a thumbnail may be (a spread of two landscape pages is scaled down to fit). */
const MAX_W = 116;

const label_of = (spread: number[]) => (spread.length > 1 ? `${spread[0]}–${spread[1]}` : `${spread[0]}`);

/**
 * Thumbnails of every page or spread down the left of the editor, with the hotspot count on
 * each. Only the thumbnails in view are rendered, so long catalogs stay smooth.
 */
export function PageList({ layout }: { layout: PublicationLayout }) {
  const pages = useEditorStore((state) => state.pages);
  const spread_index = useEditorStore((state) => state.spread);
  const set_spread = useEditorStore((state) => state.setSpread);
  const overlays = useEditorStore((state) => state.overlays);
  const spreads = useMemo(() => to_spreads(pages.length, layout), [pages.length, layout]);
  const list_ref = useRef<HTMLDivElement>(null);
  const { start, end, reveal } = useVerticalWindow(list_ref, spreads.length, STRIDE);

  useEffect(() => reveal(spread_index), [spread_index, reveal]);

  return (
    <nav aria-label="Pages" className="hidden min-h-0 w-[148px] flex-none flex-col border-r border-line bg-surface min-[761px]:flex">
      <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
        <span className="text-2xs font-semibold tracking-[0.08em] text-faint uppercase">Pages</span>
        <span className="text-xs font-medium text-muted tabular-nums">{pages.length}</span>
      </div>

      <div ref={list_ref} className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        <div className="box-border" style={{ height: spreads.length * STRIDE, paddingTop: start * STRIDE }}>
          {spreads.slice(start, end).map((spread, offset) => {
            const index = start + offset;
            const on = index === spread_index;
            const count = spread.reduce((sum, page) => sum + (overlays[page]?.items.length ?? 0), 0);
            const widths = spread.map((number) => {
              const page = pages[number - 1];
              return page ? (THUMB_H * page.width) / page.height : 0;
            });
            const scale = Math.min(1, MAX_W / (widths.reduce((a, b) => a + b, 0) || 1));
            return (
              <button
                key={index}
                type="button"
                onClick={() => set_spread(index)}
                aria-label={`Pages ${label_of(spread)}${count ? `, ${count} hotspots` : ""}`}
                aria-current={on}
                style={{ height: STRIDE }}
                className={cn("box-border flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 border-0 px-2 hover:bg-surface-2", on ? "bg-surface-2" : "bg-transparent")}
              >
                <span className={cn("flex overflow-hidden rounded-[3px] bg-white shadow-[0_1px_4px_rgba(0,0,0,0.18)]", on && "outline-2 outline-offset-2 outline-ink")}>
                  {spread.map((number, i) => {
                    const page = pages[number - 1];
                    if (!page?.images) return null;
                    const width = Math.round(widths[i] * scale);
                    const height = Math.round(THUMB_H * scale);
                    // Sized before it loads: a lazy image with no width never loads.
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our own API
                    return <img key={number} src={page.images.thumb} alt="" loading="lazy" width={width} height={height} style={{ width, height }} className="block bg-[#f1f1f1] object-cover" />;
                  })}
                </span>
                <span className={cn("flex items-center gap-1 text-2xs tabular-nums", on ? "font-semibold text-ink" : "text-muted")}>
                  {label_of(spread)}
                  {count > 0 && <em className="min-w-4 rounded-full bg-orange px-[5px] text-center text-[10px] leading-4 text-white not-italic">{count}</em>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-1 border-t border-line px-2 py-2 text-xs font-medium tabular-nums">
        <button type="button" onClick={() => set_spread(Math.max(0, spread_index - 1))} disabled={spread_index === 0} aria-label="Previous pages" className="grid size-8 cursor-pointer place-items-center rounded-lg border border-line bg-surface text-ink disabled:cursor-default disabled:text-faint">
          <ChevronUp size={16} strokeWidth={2} />
        </button>
        <span>{spreads[spread_index] ? label_of(spreads[spread_index]) : ""}</span>
        <button type="button" onClick={() => set_spread(Math.min(spreads.length - 1, spread_index + 1))} disabled={spread_index >= spreads.length - 1} aria-label="Next pages" className="grid size-8 cursor-pointer place-items-center rounded-lg border border-line bg-surface text-ink disabled:cursor-default disabled:text-faint">
          <ChevronDown size={16} strokeWidth={2} />
        </button>
      </div>
    </nav>
  );
}
