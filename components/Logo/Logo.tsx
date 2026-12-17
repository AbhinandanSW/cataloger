import { BRAND } from "@/utils/brand";
import styles from "./Logo.module.css";

/**
 * The Catorella mark: a green tile with a "C" drawn like an open catalog page and a gold
 * hotspot dot in its opening. The same drawing as public/brand/catorella-mark.svg and the favicons.
 */
export function LogoMark({ size = 28, inverted = false, className }: { size?: number; inverted?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
      style={{ flex: "none" }}
    >
      <rect width="64" height="64" rx="15" fill={inverted ? "rgba(255,255,255,0.14)" : BRAND.color} />
      <path d="M42.5 22.4A15 15 0 1 0 42.5 41.6" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
      <circle cx="46.5" cy="32" r="5.5" fill={BRAND.gold} />
    </svg>
  );
}

/** Mark + "Catorella", optionally with the tagline under it. `inverted` is for dark or coloured backgrounds. */
export function Logo({
  size = 28,
  tagline = false,
  inverted = false,
  className,
}: {
  size?: number;
  tagline?: boolean;
  inverted?: boolean;
  className?: string;
}) {
  return (
    <span className={[styles.logo, inverted ? styles.inverted : "", className].filter(Boolean).join(" ")}>
      <LogoMark size={size} inverted={inverted} />
      <span className={styles.words}>
        <span className={styles.name} style={{ fontSize: Math.round(size * 0.62) }}>
          {BRAND.name}
        </span>
        {tagline && <span className={styles.tagline}>{BRAND.tagline}</span>}
      </span>
    </span>
  );
}
