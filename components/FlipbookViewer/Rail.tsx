"use client";

import { useState } from "react";
import styles from "./FlipbookViewer.module.css";

/**
 * Buttons of the reader's left rail, and the Share button.
 */

export function RailButton({
  label,
  icon,
  on,
  onClick,
  badge,
}: {
  label: string;
  icon: string;
  on: boolean;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <button
      type="button"
      className={`${styles.railBtn} ${on ? styles.railOn : ""}`}
      aria-pressed={on}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={icon} />
      </svg>
      <span>{label}</span>
      {badge ? <em className={styles.badge}>{badge}</em> : null}
    </button>
  );
}

export function ShareButton() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={styles.railBtn}
      onClick={async () => {
        const url = window.location.href.replace(/[?&]preview=1/, "");
        try {
          if (navigator.share)
            await navigator.share({ url, title: document.title });
          else {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        } catch {}
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
      </svg>
      <span>{copied ? "Copied" : "Share"}</span>
    </button>
  );
}
