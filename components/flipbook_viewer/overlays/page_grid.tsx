"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/common/cn";
import type { ViewerPageMeta } from "@/types/api";
import { ReaderIconButton } from "../reader_ui";

const THUMB_HEIGHT = 190;

type PageGridProps = {
  title: string;
  pages: ViewerPageMeta[];
  spreads: number[][];
  current: number;
  onPick: (page: number) => void;
  onClose: () => void;
};

/** "All pages": every spread as a large thumbnail on a full-screen grid. Esc is handled by the reader. */
export function PageGrid({ title, pages, spreads, current, onPick, onClose }: PageGridProps) {
  const current_item = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    current_item.current?.scrollIntoView({ block: "center" });
    current_item.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-label="All pages" className="fixed inset-0 z-60 flex flex-col bg-reader-bg">
      <div className="flex flex-none items-center justify-between gap-3 border-b border-reader-line bg-reader-panel px-5 py-3">
        <div className="flex min-w-0 flex-col">
          <b>All pages</b>
          <span className="truncate text-sm text-reader-muted">
            {title} · {pages.length} pages
          </span>
        </div>
        <ReaderIconButton onClick={onClose} aria-label="Close" title="Close (Esc)">
          ×
        </ReaderIconButton>
      </div>

      <div className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(150px,1fr))] content-start gap-x-2.5 gap-y-4 overflow-y-auto p-3.5 min-[761px]:grid-cols-[repeat(auto-fill,minmax(290px,1fr))] min-[761px]:gap-x-5 min-[761px]:gap-y-7 min-[761px]:p-6">
        {spreads.map((spread, index) => {
          const on = index === current;
          return (
            <button
              key={index}
              ref={on ? current_item : undefined}
              type="button"
              aria-current={on ? "page" : undefined}
              onClick={() => onPick(spread[0])}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-[10px] border-2 p-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-reader-accent",
                on ? "border-reader-accent bg-reader-accent-soft font-semibold text-reader-accent" : "border-transparent bg-transparent text-reader-muted hover:bg-reader-panel",
              )}
            >
              <span className="flex max-w-full shadow-[0_1px_3px_rgba(15,36,26,0.12),0_8px_24px_rgba(15,36,26,0.14)]">
                {spread.map((page_number) => {
                  const page = pages[page_number - 1];
                  const width = Math.round((THUMB_HEIGHT * page.width) / page.height);
                  return (
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
                    <img
                      key={page_number}
                      src={page.thumb}
                      alt={`Page ${page_number}`}
                      loading="lazy"
                      width={width}
                      height={THUMB_HEIGHT}
                      style={{ width }}
                      className="block h-auto max-w-1/2 bg-white only:max-w-full"
                    />
                  );
                })}
              </span>
              <small className="text-[12.5px]">{spread.length > 1 ? `Pages ${spread.join("–")}` : `Page ${spread[0]}`}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}
