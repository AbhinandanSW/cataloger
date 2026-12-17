import { BRAND } from "@/common/brand";
import { cn } from "@/common/cn";

/**
 * The Catorella mark: a green tile with a "C" drawn like an open catalog page and a gold
 * hotspot dot in its opening. Same drawing as assets/brand/catorella-mark.svg and the favicons.
 */
export function LogoMark({ size = 28, inverted = false, className }: { size?: number; inverted?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" className={cn("flex-none", className)}>
      <rect width="64" height="64" rx="15" fill={inverted ? "rgba(255,255,255,0.14)" : BRAND.color} />
      <path d="M42.5 22.4A15 15 0 1 0 42.5 41.6" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
      <circle cx="46.5" cy="32" r="5.5" fill={BRAND.gold} />
    </svg>
  );
}

type LogoProps = { size?: number; tagline?: boolean; inverted?: boolean; className?: string };

/** Mark and name, optionally with the tagline. `inverted` is for dark or coloured backgrounds. */
export function Logo({ size = 28, tagline = false, inverted = false, className }: LogoProps) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2.5", inverted ? "text-white" : "text-ink", className)}>
      <LogoMark size={size} inverted={inverted} />
      <span className="flex min-w-0 flex-col leading-[1.1]">
        <span className="whitespace-nowrap font-bold tracking-[-0.02em]" style={{ fontSize: Math.round(size * 0.62) }}>
          {BRAND.name}
        </span>
        {tagline && <span className={cn("mt-[3px] whitespace-nowrap text-2xs", inverted ? "text-white/80" : "text-muted")}>{BRAND.tagline}</span>}
      </span>
    </span>
  );
}
