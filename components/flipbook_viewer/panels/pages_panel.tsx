import { cn } from "@/common/cn";
import type { ViewerPageMeta } from "@/types/api";

const THUMB_HEIGHT = 72;

type PagesPanelProps = { pages: ViewerPageMeta[]; spreads: number[][]; current: number; onPick: (page: number) => void };

/** Thumbnails of every spread. */
export function PagesPanel({ pages, spreads, current, onPick }: PagesPanelProps) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {spreads.map((spread, index) => (
        <button
          key={index}
          type="button"
          onClick={() => onPick(spread[0])}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-sm border-[1.5px] bg-transparent p-1.5 text-reader-muted hover:bg-reader-bg",
            index === current ? "border-reader-accent" : "border-transparent",
          )}
        >
          <span className="flex h-[72px]">
            {spread.map((page_number) => {
              // Sized before it loads: a lazy image with no width counts as off-screen and never loads.
              const page = pages[page_number - 1];
              const width = Math.round((THUMB_HEIGHT * page.width) / page.height);
              return (
                // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
                <img key={page_number} src={page.thumb} alt={`Page ${page_number}`} loading="lazy" width={width} height={THUMB_HEIGHT} className="h-[72px] bg-white" style={{ width }} />
              );
            })}
          </span>
          <small>{spread.join("–")}</small>
        </button>
      ))}
    </div>
  );
}
