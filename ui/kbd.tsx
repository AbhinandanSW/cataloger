import type { ReactNode } from "react";
import { cn } from "@/common/cn";

const TONES = {
  /** A key cap on light surfaces. */
  light: "min-w-5 border border-b-2 border-line-strong bg-surface text-center text-[10.5px] leading-[17px] text-ink",
  /** On dark tooltips and hints. */
  dark: "bg-white/15 text-[11px] leading-[18px]",
};

/** A keyboard key, as in "press Esc". */
export function Kbd({ tone = "light", className, children }: { tone?: keyof typeof TONES; className?: string; children: ReactNode }) {
  return <kbd className={cn("rounded-[5px] px-1.5 font-mono font-semibold", TONES[tone], className)}>{children}</kbd>;
}
