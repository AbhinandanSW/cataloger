import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/common/cn";

export type ChipTone = "neutral" | "accent" | "ok" | "warn" | "bad" | "outline" | "solid";

const TONES: Record<ChipTone, string> = {
  neutral: "bg-idle-soft text-idle",
  accent: "bg-accent-soft text-accent",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  outline: "bg-transparent text-accent ring-1 ring-inset ring-accent-soft-2",
  solid: "bg-accent text-accent-ink",
};

type ChipProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: ChipTone;
  /** Small dot before the label (status chips). */
  dot?: boolean;
  /** Shows a × button that calls this. */
  onRemove?: () => void;
  removeLabel?: string;
  icon?: ReactNode;
};

/** Small rounded label: statuses, counts, tags, filters. */
export function Chip({ tone = "neutral", dot, onRemove, removeLabel = "Remove", icon, className, children, ...rest }: ChipProps) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-2xs font-semibold",
        TONES[tone],
        className,
      )}
      {...rest}
    >
      {dot && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {icon}
      {children}
      {onRemove && (
        <button
          type="button"
          aria-label={removeLabel}
          onClick={onRemove}
          className="-mr-1 grid size-4 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-current opacity-70 hover:opacity-100"
        >
          ×
        </button>
      )}
    </span>
  );
}
