"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useEditorStore } from "@/hooks/useEditorStore";
import { toSpreads } from "@/utils/geometry";
import { ACTION_LABELS } from "@/utils/hotspots";
import styles from "../page.module.css";
import { PageCanvas } from "./PageCanvas";

/**
 * Shows the current page or spread at the largest size that fits.
 */

export function Stage({ layout }: { layout: "booklet" | "single" }) {
  const pages = useEditorStore((s) => s.pages);
  const spreadIndex = useEditorStore((s) => s.spread);
  const tool = useEditorStore((s) => s.tool);
  const spreads = useMemo(
    () => toSpreads(pages.length, layout),
    [pages.length, layout],
  );
  const spread = spreads[Math.min(spreadIndex, spreads.length - 1)] ?? [];
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setBox({ w: entry.contentRect.width, h: entry.contentRect.height }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const metas = spread.map((n) => pages[n - 1]).filter(Boolean);
  const totalAspect =
    metas.reduce((sum, p) => sum + p.width / p.height, 0) || 1;
  const pad = 48;
  const height = Math.max(
    100,
    Math.min(box.h - pad, (box.w - pad) / totalAspect),
  );

  return (
    <div
      ref={ref}
      className={`${styles.stage} ${tool !== "select" ? styles.drawing : ""}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget)
          useEditorStore.getState().select(null);
      }}
    >
      {tool !== "select" && (
        <div className={styles.hint} role="status">
          Drag on the page to draw a {ACTION_LABELS[tool].toLowerCase()} hotspot
          · Esc to cancel
        </div>
      )}
      <div className={styles.spread}>
        {metas.map((p) => (
          <PageCanvas
            key={p.pageNumber}
            pageNumber={p.pageNumber}
            height={height}
            width={(height * p.width) / p.height}
          />
        ))}
      </div>
    </div>
  );
}
