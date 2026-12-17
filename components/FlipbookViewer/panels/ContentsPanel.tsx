"use client";

import type { ViewerManifest } from "@/types/api";
import styles from "../FlipbookViewer.module.css";

/**
 * Sidebar: table of contents.
 */

/** Table of contents; the entry for the page on screen is highlighted. */
export function ContentsPanel({
  toc,
  current,
  onPick,
}: {
  toc: ViewerManifest["toc"];
  current: number[];
  onPick: (page: number) => void;
}) {
  // The last entry that starts on or before the current spread is "where you are".
  const here = toc.reduce<string | null>(
    (acc, e) => (e.page <= Math.max(...current) ? e.id : acc),
    null,
  );
  return (
    <nav aria-label="Contents">
      <ol className={styles.toc}>
        {toc.map((e) => (
          <li key={e.id} style={{ paddingLeft: e.level * 14 }}>
            <button
              type="button"
              className={e.id === here ? styles.tocOn : undefined}
              aria-current={e.id === here ? "location" : undefined}
              onClick={() => onPick(e.page)}
            >
              <span className={e.level === 0 ? styles.tocChapter : undefined}>
                {e.title}
              </span>
              <small>{e.page}</small>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
