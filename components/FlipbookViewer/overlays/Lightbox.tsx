"use client";

import type { ReactNode } from "react";
import styles from "../FlipbookViewer.module.css";

/**
 * Full-screen frame for videos and external pages.
 */

export function Lightbox({
  children,
  onClose,
  maxWidth,
  maxHeight,
}: {
  children: ReactNode;
  onClose: () => void;
  maxWidth?: number;
  maxHeight?: number;
}) {
  return (
    <div
      className={styles.lightbox}
      role="dialog"
      aria-modal="true"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={styles.lightboxInner}
        style={{ maxWidth: maxWidth ?? 960, maxHeight: maxHeight ?? undefined }}
      >
        <button
          type="button"
          className={styles.lightboxClose}
          onClick={onClose}
          aria-label="Close"
        >
          ×
        </button>
        {children}
      </div>
    </div>
  );
}
