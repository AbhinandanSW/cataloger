import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/common/cn";
import { ReaderIconButton } from "./reader_ui";

type SidePanelProps = { title: string; narrow: boolean; side: "left" | "right"; onClose: () => void; children: ReactNode };

/**
 * The panel beside the toolbar: on the left, or on the right when the toolbar is on the right.
 * On phones it slides over the pages with a backdrop.
 */
export function SidePanel({ title, narrow, side, onClose, children }: SidePanelProps) {
  const right = side === "right";
  return (
    <>
      {narrow && <button type="button" aria-label="Close panel" onClick={onClose} className="absolute inset-0 z-6 cursor-pointer border-0 bg-[rgba(0,0,0,0.3)]" />}

      <aside
        aria-label={title}
        className={cn(
          "absolute inset-y-0 z-7 flex w-[min(300px,calc(100%-40px))] flex-none flex-col gap-2.5 border-reader-line bg-reader-panel p-3 min-[761px]:relative min-[761px]:z-4 min-[761px]:w-[260px] min-[761px]:shadow-none",
          right ? "right-0 border-l shadow-[-8px_0_24px_rgba(0,0,0,0.15)]" : "left-0 border-r shadow-[8px_0_24px_rgba(0,0,0,0.15)]",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-reader-line pb-2 text-base">
          <b>{title}</b>
          <ReaderIconButton onClick={onClose} aria-label="Close panel" title="Close (Esc)">
            ×
          </ReaderIconButton>
        </div>

        {/* The tab on the panel's edge, clear of the page-turn arrow in the middle. */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide panel"
          title="Hide panel"
          className={cn(
            "absolute top-14 z-3 h-14 w-[18px] cursor-pointer border border-reader-line bg-reader-panel p-0 text-base leading-none text-reader-muted hover:text-reader-accent",
            right ? "-left-[18px] rounded-l-md border-r-0 shadow-[-2px_0_6px_rgba(0,0,0,0.06)]" : "-right-[18px] rounded-r-md border-l-0 shadow-[2px_0_6px_rgba(0,0,0,0.06)]",
          )}
        >
          {right ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronLeft size={18} aria-hidden="true" />}
        </button>

        <div className="-mx-3 -mb-3 min-h-0 flex-1 overflow-y-auto px-3 pb-3">{children}</div>
      </aside>
    </>
  );
}
