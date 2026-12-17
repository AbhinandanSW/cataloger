"use client";

import { useEffect, useRef } from "react";
import type { ViewerPageMeta } from "@/types/api";
import styles from "../FlipbookViewer.module.css";

/**
 * "All pages": every spread as a large thumbnail on a full-screen grid. Pick one to go there.
 * Esc or ✕ closes it (Esc is handled by the reader).
 */

const THUMB_H = 190;

export function PageGrid({
  title,
  pages,
  spreads,
  current,
  onPick,
  onClose,
}: {
  title: string;
  pages: ViewerPageMeta[];
  spreads: number[][];
  current: number;
  onPick: (page: number) => void;
  onClose: () => void;
}) {
  const currentRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "center" });
    currentRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className={styles.gridOverlay} role="dialog" aria-modal="true" aria-label="All pages">
      <div className={styles.gridHead}>
        <div>
          <b>All pages</b>
          <span>
            {title} · {pages.length} pages
          </span>
        </div>
        <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close" title="Close (Esc)">
          ×
        </button>
      </div>
      <div className={styles.gridBody}>
        {spreads.map((s, i) => (
          <button
            key={i}
            ref={i === current ? currentRef : undefined}
            type="button"
            className={`${styles.gridItem} ${i === current ? styles.gridItemOn : ""}`}
            onClick={() => onPick(s[0])}
            aria-current={i === current ? "page" : undefined}
          >
            <span className={styles.gridImgs}>
              {s.map((n) => {
                const p = pages[n - 1];
                const w = Math.round((THUMB_H * p.width) / p.height);
                return (
                  // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
                  <img key={n} src={p.thumb} alt={`Page ${n}`} loading="lazy" width={w} height={THUMB_H} style={{ width: w }} />
                );
              })}
            </span>
            <small>{s.length > 1 ? `Pages ${s.join("–")}` : `Page ${s[0]}`}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
