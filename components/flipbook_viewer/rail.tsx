"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/common/cn";
import { RAIL_ICONS } from "./rail_icons";

/** Buttons of the reader's left rail. Labels hide on phones, where the rail is narrower. */

const BUTTON_CLASS =
  "relative flex w-[46px] cursor-pointer flex-col items-center gap-[3px] rounded-sm border-0 px-0.5 py-[7px] text-[10px] min-[761px]:w-[58px] [&_svg]:size-[19px]";

type RailButtonProps = { label: string; icon: LucideIcon; on: boolean; onClick: () => void; badge?: number };

export function RailButton({ label, icon: Icon, on, onClick, badge }: RailButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(BUTTON_CLASS, on ? "bg-reader-accent-soft text-reader-accent" : "bg-transparent text-reader-muted hover:bg-reader-bg hover:text-reader-ink")}
    >
      <Icon strokeWidth={1.9} aria-hidden="true" />
      <span className="hidden min-[761px]:inline">{label}</span>
      {badge ? <em className="absolute right-[9px] top-[3px] rounded-full bg-reader-accent px-[5px] text-[9px] font-bold not-italic text-reader-bg">{badge}</em> : null}
    </button>
  );
}

/** Shares the page with the system share sheet, or copies the link where there is none. */
export function ShareButton() {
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
    <button type="button" onClick={share} className={cn(BUTTON_CLASS, "bg-transparent text-reader-muted hover:bg-reader-bg hover:text-reader-ink")}>
      <RAIL_ICONS.share strokeWidth={1.9} aria-hidden="true" />
      <span className="hidden min-[761px]:inline">{copied ? "Copied" : "Share"}</span>
    </button>
  );
}
