import { BRAND } from "@/common/brand";
import { cn } from "@/common/cn";

/**
 * The WizCatalog mark: a black tile with a white "W" and an orange hotspot dot over its middle
 * peak. Same drawing as assets/brand/wizcatalog-mark.svg and the favicons.
 */
export function LogoMark({ size = 28, inverted = false, className }: { size?: number; inverted?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" className={cn("flex-none", className)}>
      <rect width="64" height="64" rx="15" fill={inverted ? "rgba(255,255,255,0.14)" : BRAND.color} />
      <path d="M13.5 23 L22.5 45 L32 29 L41.5 45 L50.5 23" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="16.5" r="5.5" fill={BRAND.gold} />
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
