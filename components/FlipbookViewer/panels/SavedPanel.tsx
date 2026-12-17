"use client";

import styles from "../FlipbookViewer.module.css";
import type { SavedItem } from "../types";

/**
 * Sidebar: products the reader saved (heart).
 */

export function SavedPanel({
  items,
  onRemove,
}: {
  items: SavedItem[];
  onRemove: (sku: string) => void;
}) {
  if (items.length === 0)
    return <p className={styles.muted}>Tap ♡ on a product to save it here.</p>;
  return (
    <ul className={styles.savedList}>
      {items.map((s) => (
        <li key={s.sku}>
          {s.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
            <img src={s.image} alt="" />
          ) : (
            <span className={styles.noImg} />
          )}
          <span>
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            ) : (
              s.title
            )}
            <small>{s.sku}</small>
          </span>
          <button
            type="button"
            onClick={() => onRemove(s.sku)}
            aria-label={`Remove ${s.title}`}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
