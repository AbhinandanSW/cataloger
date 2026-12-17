import { cn } from "@/common/cn";
import type { ViewerManifest } from "@/types/api";

type ContentsPanelProps = { toc: ViewerManifest["toc"]; current: number[]; onPick: (page: number) => void };

/** Table of contents. The entry for the pages on screen is highlighted. */
export function ContentsPanel({ toc, current, onPick }: ContentsPanelProps) {
  // The last entry that starts on or before the current spread is "where you are".
  const last_page = Math.max(...current);
  const here = toc.reduce<string | null>((found, entry) => (entry.page <= last_page ? entry.id : found), null);

  return (
    <nav aria-label="Contents">
      <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
        {toc.map((entry) => {
          const on = entry.id === here;
          return (
            <li key={entry.id} style={{ paddingLeft: entry.level * 14 }}>
              <button
                type="button"
                aria-current={on ? "location" : undefined}
                onClick={() => onPick(entry.page)}
                className={cn(
                  "flex w-full cursor-pointer items-baseline gap-2 rounded-sm border-0 px-2 py-[7px] text-left text-sm",
                  on ? "bg-reader-accent-soft text-reader-accent" : "bg-transparent text-reader-ink hover:bg-reader-bg",
                )}
              >
                <span className={cn("min-w-0 flex-1", entry.level === 0 && "font-semibold")}>{entry.title}</span>
                <small className="tabular-nums text-reader-muted">{entry.page}</small>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
