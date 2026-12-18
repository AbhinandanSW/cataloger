"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/common/cn";
import { RAIL_ICONS } from "./rail_icons";

/**
 * Buttons of the reader's toolbar. In a vertical bar the label sits under the icon; in a
 * horizontal one beside it. Labels hide on phones, and when the workspace turns them off.
 */

export type RailLayout = { horizontal: boolean; labels: boolean };

const button_class = ({ horizontal, labels }: RailLayout) =>
  cn(
    "relative flex flex-none cursor-pointer items-center rounded-lg border-0 text-[10px] [&_svg]:size-[19px]",
    horizontal ? "h-10 gap-1.5 px-2 text-xs min-[761px]:px-2.5" : "w-[46px] flex-col gap-[3px] px-0.5 py-[7px]",
    !horizontal && labels && "min-[761px]:w-[58px]",
  );

const label_class = ({ labels }: RailLayout) => (labels ? "hidden min-[761px]:inline" : "sr-only");

type RailButtonProps = { label: string; icon: LucideIcon; on: boolean; onClick: () => void; badge?: number; layout: RailLayout };

export function RailButton({ label, icon: Icon, on, onClick, badge, layout }: RailButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      title={layout.labels ? undefined : label}
      className={cn(button_class(layout), on ? "bg-reader-panel font-semibold text-reader-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)] [&>svg]:text-reader-accent" : "bg-transparent text-reader-muted hover:bg-black/5 hover:text-reader-ink")}
    >
      <Icon strokeWidth={1.9} aria-hidden="true" />
      <span className={label_class(layout)}>{label}</span>
      {badge ? (
        <em className={cn("absolute rounded-full bg-reader-accent px-[5px] text-[9px] font-bold not-italic text-white", layout.horizontal ? "-top-0.5 right-0" : "right-[7px] top-[3px]")}>{badge}</em>
      ) : null}
    </button>
  );
}

/** Shares the page with the system share sheet, or copies the link where there is none. */
export function ShareButton({ layout }: { layout: RailLayout }) {
  const [copied, set_copied] = useState(false);

  const share = async () => {
    const url = window.location.href.replace(/[?&]preview=1/, "");
    try {
      if (navigator.share) return await navigator.share({ url, title: document.title });
      await navigator.clipboard.writeText(url);
      set_copied(true);
      setTimeout(() => set_copied(false), 1500);
    } catch {
      // The reader closed the share sheet, or the clipboard is not allowed.
    }
  };

  return (
    <button type="button" onClick={share} title={layout.labels ? undefined : "Share"} className={cn(button_class(layout), "bg-transparent text-reader-muted hover:bg-black/5 hover:text-reader-ink")}>
      <RAIL_ICONS.share strokeWidth={1.9} aria-hidden="true" />
      <span className={label_class(layout)}>{copied ? "Copied" : "Share"}</span>
    </button>
  );
}
