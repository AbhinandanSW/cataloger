import { cn } from "@/common/cn";
import type { EditorPage } from "@/types/api";
import type { TocEntry } from "@/types/overlay";
import { IconButton, Input } from "@/ui";

type TocRowProps = {
  entry: TocEntry;
  index: number;
  total: number;
  page?: EditorPage;
  pageCount: number;
  editable: boolean;
  autoFocus: boolean;
  onChange: (fields: Partial<TocEntry>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
};

/** One contents entry: its page thumbnail, title and page number, indented by its level. */
export function TocRow({ entry, index, total, page, pageCount, editable, autoFocus, onChange, onMove, onRemove }: TocRowProps) {
  const page_ok = entry.page >= 1 && entry.page <= pageCount;
  const action_class = "size-7 text-sm not-disabled:hover:bg-accent-soft not-disabled:hover:text-accent";

  return (
    <li style={{ marginLeft: entry.level * 28 }} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-line bg-surface px-2.5 py-2 focus-within:border-accent">
      <span className="grid h-[46px] w-[34px] flex-none place-items-center bg-surface-2 shadow-[0_1px_2px_rgba(0,0,0,0.12)]">
        {page?.images && (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
          <img src={page.images.thumb} alt="" className="max-h-full max-w-full" />
        )}
      </span>

      <input
        value={entry.title}
        placeholder={entry.level === 0 ? "Chapter title" : "Section title"}
        aria-label="Title"
        maxLength={200}
        autoFocus={autoFocus}
        disabled={!editable}
        onChange={(event) => onChange({ title: event.target.value })}
        className={cn(
          "h-[34px] min-w-0 flex-1 basis-[160px] rounded-md border border-transparent bg-transparent px-2.5 text-ink hover:border-line-strong hover:bg-surface-2 focus:border-line-strong focus:bg-surface-2 focus:outline-none",
          entry.level === 0 && "font-semibold",
        )}
      />

      <label className="flex items-center gap-1.5 text-xs text-muted">
        <span>Page</span>
        <Input
          type="number"
          min={1}
          max={pageCount}
          value={entry.page}
          aria-invalid={!page_ok}
          disabled={!editable}
          onChange={(event) => onChange({ page: Number(event.target.value) })}
          className={cn("h-8 w-[70px] px-2 text-sm", !page_ok && "border-bad")}
        />
      </label>

      {editable && (
        <span className="ml-auto flex gap-0.5">
          <IconButton label="Outdent" size="sm" className={action_class} disabled={entry.level === 0} onClick={() => onChange({ level: entry.level - 1 })}>
            ⇤
          </IconButton>
          <IconButton label="Indent" size="sm" className={action_class} disabled={entry.level === 2} onClick={() => onChange({ level: entry.level + 1 })}>
            ⇥
          </IconButton>
          <IconButton label="Move up" size="sm" className={action_class} disabled={index === 0} onClick={() => onMove(-1)}>
            ↑
          </IconButton>
          <IconButton label="Move down" size="sm" className={action_class} disabled={index === total - 1} onClick={() => onMove(1)}>
            ↓
          </IconButton>
          <IconButton label="Remove" size="sm" className="size-7 text-sm not-disabled:hover:bg-bad-soft not-disabled:hover:text-bad" onClick={onRemove}>
            ×
          </IconButton>
        </span>
      )}
    </li>
  );
}
