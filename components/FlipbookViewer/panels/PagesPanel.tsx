"use client";

import type { ViewerPageMeta } from "@/types/api";
import styles from "../FlipbookViewer.module.css";

/**
 * Sidebar: thumbnails of every page.
 */

const THUMB_H = 72;

export function PagesPanel({
  pages,
  spreads,
  current,
  onPick,
}: {
  pages: ViewerPageMeta[];
  spreads: number[][];
  current: number;
  onPick: (page: number) => void;
}) {
  return (
    <div className={styles.thumbGrid}>
      {spreads.map((s, i) => (
        <button
          key={i}
          type="button"
          className={`${styles.thumb} ${i === current ? styles.thumbOn : ""}`}
          onClick={() => onPick(s[0])}
        >
          <span className={styles.thumbImgs}>
            {s.map((n) => {
              // Sized before it loads: a lazy image with no width counts as off-screen and never loads.
              const p = pages[n - 1];
              const w = Math.round((THUMB_H * p.width) / p.height);
              return (
                // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
                <img
                  key={n}
                  src={p.thumb}
                  alt={`Page ${n}`}
                  loading="lazy"
                  width={w}
                  height={THUMB_H}
                  style={{ width: w }}
                />
              );
            })}
          </span>
          <small>{s.join("–")}</small>
        </button>
      ))}
    </div>
  );
}
