"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { RAIL_ICONS } from "./railIcons";
import styles from "./FlipbookViewer.module.css";

/**
 * Buttons of the reader's left rail, and the Share button.
 */

export function RailButton({
  label,
  icon: Icon,
  on,
  onClick,
  badge,
}: {
  label: string;
  icon: LucideIcon;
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
      <Icon strokeWidth={1.9} aria-hidden="true" />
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
      <RAIL_ICONS.share strokeWidth={1.9} aria-hidden="true" />
      <span>{copied ? "Copied" : "Share"}</span>
    </button>
  );
}
