import type { ElementType, HTMLAttributes } from "react";
import { cn } from "@/common/cn";

const PADDING = { none: "p-0", sm: "p-3", md: "p-5", lg: "p-7" };

type BoxProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  padding?: keyof typeof PADDING;
  /** "panel": white card with a border; "soft": grey inset area; "dashed": placeholder outline. */
  tone?: "panel" | "soft" | "dashed";
};

/** A surface that groups content: cards, panels, inset areas. */
export function Box({ as: Tag = "div", padding = "md", tone = "panel", className, ...rest }: BoxProps) {
  const tones = {
    panel: "rounded-lg border border-line bg-surface shadow-sm",
    soft: "rounded-md bg-surface-2",
    dashed: "rounded-lg border-[1.5px] border-dashed border-line-strong bg-surface",
  };
  return <Tag className={cn(tones[tone], PADDING[padding], className)} {...rest} />;
}

/** Thin horizontal line between sections. */
export function Divider({ className }: { className?: string }) {
  return <hr className={cn("border-0 border-t border-line", className)} />;
}
