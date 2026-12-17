"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { useEditorStore } from "@/hooks/useEditorStore";
import { toSpreads } from "@/utils/geometry";
import { ACTION_LABELS } from "@/utils/hotspots";
import styles from "../page.module.css";
import { PageCanvas } from "./PageCanvas";

/**
 * The canvas: the current page or spread on a soft desk, fitted to the window. Zoom in to place
 * small hotspots precisely (+ / − / 0 keys, or the control at the bottom right); the canvas
 * scrolls when the pages are larger than it.
 */

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

export function Stage({ layout }: { layout: "booklet" | "single" }) {
  const pages = useEditorStore((s) => s.pages);
  const spreadIndex = useEditorStore((s) => s.spread);
  const tool = useEditorStore((s) => s.tool);
  const spreads = useMemo(() => toSpreads(pages.length, layout), [pages.length, layout]);
  const spread = spreads[Math.min(spreadIndex, spreads.length - 1)] ?? [];
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const step = (dir: 1 | -1) =>
    setZoom((z) => {
      const i = ZOOMS.findIndex((v) => v >= z - 0.001);
      return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? ZOOMS.length - 1 : i) + dir))];
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "+" || e.key === "=") step(1);
      else if (e.key === "-") step(-1);
      else if (e.key === "0") setZoom(1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const metas = spread.map((n) => pages[n - 1]).filter(Boolean);
  const totalAspect = metas.reduce((sum, p) => sum + p.width / p.height, 0) || 1;
  const pad = 96;
  const fit = Math.max(100, Math.min(box.h - pad, (box.w - pad) / totalAspect));
  const height = Math.round(fit * zoom);

  return (
    <div className={styles.stageWrap}>
      <div
        ref={ref}
        className={`${styles.stage} ${tool !== "select" ? styles.drawing : ""}`}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvas) useEditorStore.getState().select(null);
        }}
      >
        <div className={styles.canvasInner} data-canvas="1">
          <div className={styles.spread}>
            {metas.map((p) => (
              <PageCanvas key={p.pageNumber} pageNumber={p.pageNumber} height={height} width={(height * p.width) / p.height} />
            ))}
          </div>
        </div>
      </div>
      {tool !== "select" && (
        <div className={styles.hint} role="status">
          Drag on the page to draw a {ACTION_LABELS[tool].toLowerCase()} hotspot · <kbd>Esc</kbd> to cancel
        </div>
      )}
      <div className={styles.zoom} role="group" aria-label="Zoom">
        <button type="button" onClick={() => step(-1)} disabled={zoom <= ZOOMS[0]} aria-label="Zoom out" title="Zoom out (−)">
          <ZoomOut size={16} strokeWidth={1.9} />
        </button>
        <button type="button" className={styles.zoomValue} onClick={() => setZoom(1)} title="Fit to window (0)">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={() => step(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} aria-label="Zoom in" title="Zoom in (+)">
          <ZoomIn size={16} strokeWidth={1.9} />
        </button>
        <span className={styles.zoomSep} aria-hidden="true" />
        <button type="button" onClick={() => setZoom(1)} aria-label="Fit to window" title="Fit to window (0)">
          <Maximize size={15} strokeWidth={1.9} />
        </button>
      </div>
    </div>
  );
}
