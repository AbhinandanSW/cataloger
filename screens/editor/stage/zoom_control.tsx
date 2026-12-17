import { Maximize, ZoomIn, ZoomOut } from "lucide-react";
import type { useZoom } from "./use_zoom";

const BUTTON_CLASS =
  "grid h-7 min-w-[30px] cursor-pointer place-items-center rounded-lg border-0 bg-transparent px-1.5 text-ink not-disabled:hover:bg-surface-2 disabled:cursor-default disabled:text-faint";

/** Zoom out, the current level (click to fit), zoom in, and fit to window. */
export function ZoomControl({ zoom }: { zoom: ReturnType<typeof useZoom> }) {
  return (
    <div role="group" aria-label="Zoom" className="absolute right-4 bottom-4 z-3 flex items-center gap-0.5 rounded-xl border border-line bg-surface p-1 shadow-float">
      <button type="button" className={BUTTON_CLASS} onClick={zoom.zoomOut} disabled={!zoom.canZoomOut} aria-label="Zoom out" title="Zoom out (−)">
        <ZoomOut size={16} strokeWidth={1.9} />
      </button>
      <button type="button" className={`${BUTTON_CLASS} min-w-[52px] text-xs font-medium tabular-nums`} onClick={zoom.fit} title="Fit to window (0)">
        {Math.round(zoom.zoom * 100)}%
      </button>
      <button type="button" className={BUTTON_CLASS} onClick={zoom.zoomIn} disabled={!zoom.canZoomIn} aria-label="Zoom in" title="Zoom in (+)">
        <ZoomIn size={16} strokeWidth={1.9} />
      </button>
      <span aria-hidden="true" className="mx-0.5 h-[18px] w-px bg-line" />
      <button type="button" className={BUTTON_CLASS} onClick={zoom.fit} aria-label="Fit to window" title="Fit to window (0)">
        <Maximize size={15} strokeWidth={1.9} />
      </button>
    </div>
  );
}
