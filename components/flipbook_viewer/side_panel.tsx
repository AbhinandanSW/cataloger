import type { ReactNode } from "react";
import { ReaderIconButton } from "./reader_ui";

type SidePanelProps = { title: string; narrow: boolean; onClose: () => void; children: ReactNode };

/** The panel beside the rail. On phones it slides over the pages with a backdrop. */
export function SidePanel({ title, narrow, onClose, children }: SidePanelProps) {
  return (
    <>
      {narrow && <button type="button" aria-label="Close panel" onClick={onClose} className="absolute inset-y-0 left-[52px] right-0 z-3 cursor-pointer border-0 bg-[rgba(15,36,26,0.3)]" />}

      <aside
        aria-label={title}
        className="absolute inset-y-0 left-[52px] z-4 flex w-[min(300px,calc(100%-92px))] flex-none flex-col gap-2.5 border-r border-reader-line bg-reader-panel p-3 shadow-[8px_0_24px_rgba(15,36,26,0.15)] min-[761px]:relative min-[761px]:left-0 min-[761px]:w-[260px] min-[761px]:shadow-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-reader-line pb-2 text-base">
          <b>{title}</b>
          <ReaderIconButton onClick={onClose} aria-label="Close panel" title="Close (Esc)">
            ×
          </ReaderIconButton>
        </div>

        {/* The arrow on the panel's edge, clear of the page-turn arrow in the middle. */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide panel"
          title="Hide panel"
          className="absolute -right-[18px] top-14 z-3 h-14 w-[18px] cursor-pointer rounded-r-md border border-l-0 border-reader-line bg-reader-panel p-0 text-base leading-none text-reader-muted shadow-[2px_0_6px_rgba(15,36,26,0.06)] hover:text-reader-accent"
        >
          ‹
        </button>

        <div className="-mx-3 -mb-3 min-h-0 flex-1 overflow-y-auto px-3 pb-3">{children}</div>
      </aside>
    </>
  );
}
