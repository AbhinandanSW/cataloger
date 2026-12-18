"use client";

import { useMemo, useRef } from "react";
import { to_spreads } from "@/common/geometry";
import { ACTION_LABELS } from "@/common/hotspots";
import { useEditorStore } from "@/stores/use_editor_store";
import { useElementSize } from "@/hooks/use_element_size";
import type { PublicationLayout } from "@/types/enums";
import { Kbd } from "@/ui";
import { PageCanvas } from "./page_canvas";
import { useZoom } from "./use_zoom";
import { ActionBar } from "../action_bar";

/** Room around the pages at 100% zoom (more below, for the action bar). */
const STAGE_PADDING = 96;
const BAR_ROOM = 72;
const MIN_PAGE_HEIGHT = 100;

/** A light grey desk with a faint dot grid, so the pages read as paper. */
const DESK = "bg-desk bg-[radial-gradient(circle,rgba(0,0,0,0.09)_1px,transparent_1.3px)] bg-size-[22px_22px]";

/**
 * The current page or spread, fitted to the window. Zoom in to place small hotspots
 * precisely; the desk scrolls when the pages are larger than it.
 */
export function Stage({ layout }: { layout: PublicationLayout }) {
  const pages = useEditorStore((state) => state.pages);
  const spread_index = useEditorStore((state) => state.spread);
  const tool = useEditorStore((state) => state.tool);
  const spreads = useMemo(() => to_spreads(pages.length, layout), [pages.length, layout]);
  const spread = spreads[Math.min(spread_index, spreads.length - 1)] ?? [];
  const desk = useRef<HTMLDivElement>(null);
  const size = useElementSize(desk, { w: 800, h: 600 });
  const zoom = useZoom();

  const shown = spread.map((number) => pages[number - 1]).filter(Boolean);
  const total_aspect = shown.reduce((sum, page) => sum + page.width / page.height, 0) || 1;
  const fit = Math.max(MIN_PAGE_HEIGHT, Math.min(size.h - STAGE_PADDING - BAR_ROOM, (size.w - STAGE_PADDING) / total_aspect));
  const height = Math.round(fit * zoom.zoom);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={desk}
        className={`absolute inset-0 flex overflow-auto ${DESK}`}
        onPointerDown={(event) => {
          // A press on the empty desk clears the selection.
          if (event.target === event.currentTarget || (event.target as HTMLElement).dataset.canvas) useEditorStore.getState().select(null);
        }}
      >
        <div data-canvas="1" className="m-auto px-12 pt-12 pb-[120px]">
          <div className="flex rounded-[3px] shadow-[0_1px_2px_rgba(0,0,0,0.08),0_18px_50px_rgba(0,0,0,0.18)]">
            {shown.map((page) => (
              <PageCanvas key={page.pageNumber} pageNumber={page.pageNumber} height={height} width={(height * page.width) / page.height} />
            ))}
          </div>
        </div>
      </div>

      {tool !== "select" && (
        <div role="status" className="pointer-events-none absolute top-3.5 left-1/2 z-3 -translate-x-1/2 rounded-full bg-ink px-3.5 py-[7px] text-[12.5px] font-medium whitespace-nowrap text-white shadow-float">
          Drag on the page to draw a {ACTION_LABELS[tool].toLowerCase()} hotspot · <Kbd tone="dark">Esc</Kbd> to cancel
        </div>
      )}
      <ActionBar zoom={zoom} />
    </div>
  );
}
