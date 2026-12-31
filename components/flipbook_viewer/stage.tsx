"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, type ReactNode, type Ref } from "react";
import { cn } from "@/common/cn";
import type { PageEffect, PageNumberStyle } from "@/types/settings";

const NAV_CLASS =
  "absolute top-1/2 z-3 hidden h-16 w-10 -translate-y-1/2 cursor-pointer rounded-md border-0 bg-reader-panel text-[30px] leading-none text-reader-ink shadow-[0_2px_8px_rgba(0,0,0,0.12)] disabled:cursor-default disabled:opacity-20 min-[761px]:grid min-[761px]:place-items-center";

/** The CSS animation for a page change, by effect and direction. */
function spread_animation(effect: PageEffect, direction: 1 | -1, page_turn_drawn: boolean) {
  switch (effect) {
    case "none":
      return "";
    case "fade":
      return "motion-safe:animate-fade-in";
    case "flip":
      // A real two-page turn is drawn by <PageTurn>; otherwise the whole spread swings in.
      if (page_turn_drawn) return "";
      return direction > 0 ? "origin-left motion-safe:animate-swing-next" : "origin-right motion-safe:animate-swing-prev";
    default:
      return direction > 0 ? "motion-safe:animate-slide-next" : "motion-safe:animate-slide-prev";
  }
}

type StageProps = {
  ref: Ref<HTMLElement>;
  /** Changes per spread, restarting the animation. */
  spreadKey: number;
  effect: PageEffect;
  direction: 1 | -1;
  pageTurnDrawn: boolean;
  pageNumbers: PageNumberStyle;
  /** Page numbers under each page, with each page's width. */
  pagesUnder: { pageNumber: number; width: number }[];
  /** "4–5 / 24" in the corner. */
  counter: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  children: ReactNode;
};

/** The middle of the reader: the spread, the page-turn arrows, swipe on touch screens. */
export function Stage({ ref, spreadKey, effect, direction, pageTurnDrawn, pageNumbers, pagesUnder, counter, canPrev, canNext, onPrev, onNext, children }: StageProps) {
  const swipe_start = useRef<number | null>(null);

  return (
    <main
      ref={ref}
      onPointerDown={(event) => (swipe_start.current = event.pointerType === "touch" ? event.clientX : null)}
      onPointerUp={(event) => {
        if (swipe_start.current == null) return;
        const moved = event.clientX - swipe_start.current;
        swipe_start.current = null;
        if (moved < -50) onNext();
        if (moved > 50) onPrev();
      }}
      className="relative grid min-w-0 flex-1 touch-pan-y place-items-center overflow-hidden"
    >
      <button type="button" onClick={onPrev} disabled={!canPrev} aria-label="Previous page" className={cn(NAV_CLASS, "left-2.5")}>
        <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
      </button>

      <div className="flex flex-col items-center gap-2">
        <div
          key={spreadKey}
          className={cn("relative flex shadow-[0_1px_3px_rgba(0,0,0,0.1),0_16px_48px_rgba(0,0,0,0.16)]", spread_animation(effect, direction, pageTurnDrawn))}
        >
          {children}
        </div>

        {pageNumbers === "onPage" && (
          <div className="flex text-xs tabular-nums text-reader-muted">
            {pagesUnder.map((page) => (
              <span key={page.pageNumber} className="text-center" style={{ width: page.width }}>
                {page.pageNumber}
              </span>
            ))}
          </div>
        )}
      </div>

      {pageNumbers === "counter" && (
        <span aria-live="polite" className="pointer-events-none absolute bottom-3.5 right-4 z-5 rounded-full bg-[rgba(17,24,39,0.72)] px-2.5 py-1 text-[12.5px] font-semibold tabular-nums text-white">
          {counter}
        </span>
      )}

      <button type="button" onClick={onNext} disabled={!canNext} aria-label="Next page" className={cn(NAV_CLASS, "right-2.5")}>
        <ChevronRight size={22} strokeWidth={2} aria-hidden="true" />
      </button>
    </main>
  );
}
