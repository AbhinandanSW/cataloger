import { cn } from "@/common/cn";
import { ReaderIconButton } from "./reader_ui";

type ViewMode = "single" | "double";

type TopBarProps = {
  workspaceName: string;
  publicationName: string;
  /** "Page 4–5 of 24", or nothing when page numbers are shown elsewhere. */
  pageInfo?: string;
  mode: ViewMode;
  /** Phones always show one page, so the switch is hidden. */
  canSwitchMode: boolean;
  onMode: (mode: ViewMode) => void;
};

const toggle_full_screen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});

/** Workspace and publication name, page info, one/two pages and full screen. */
export function TopBar({ workspaceName, publicationName, pageInfo, mode, canSwitchMode, onMode }: TopBarProps) {
  const modes: { value: ViewMode; label: string }[] = [
    { value: "single", label: "1 page" },
    { value: "double", label: "2 pages" },
  ];

  return (
    <header className="flex flex-none items-center justify-between gap-3 border-b border-reader-line bg-reader-panel px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden="true" className="grid size-[26px] flex-none place-items-center rounded-sm bg-reader-accent text-xs font-extrabold text-white">
          {workspaceName.slice(0, 1).toUpperCase()}
        </span>
        <span className="whitespace-nowrap font-semibold">{workspaceName}</span>
        <span className="hidden truncate text-reader-muted min-[761px]:inline">· {publicationName}</span>
      </div>

      <div className="flex items-center gap-2.5 text-xs text-reader-muted">
        {pageInfo && <span className="hidden whitespace-nowrap min-[761px]:inline">{pageInfo}</span>}
        {canSwitchMode && (
          <div role="group" aria-label="Page view" className="flex overflow-hidden rounded-sm border border-reader-line">
            {modes.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={mode === option.value}
                onClick={() => onMode(option.value)}
                className={cn("cursor-pointer border-0 px-2.5 py-[5px] text-xs", mode === option.value ? "bg-reader-button font-semibold text-white" : "bg-transparent text-reader-muted")}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
        <ReaderIconButton onClick={toggle_full_screen} aria-label="Full screen" title="Full screen">
          ⤢
        </ReaderIconButton>
      </div>
    </header>
  );
}
