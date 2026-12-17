import { cn } from "@/common/cn";
import { PUBLICATION_STATUSES, type PublicationStatus } from "@/types/enums";
import { STATUS_LABEL } from "./labels";

type StatusFilterProps = {
  value: PublicationStatus | undefined;
  counts?: Record<PublicationStatus, number>;
  onChange: (status: PublicationStatus | undefined) => void;
};

/** "All · Draft · Unlisted · Live · Archived" with a count on each. */
export function StatusFilter({ value, counts, onChange }: StatusFilterProps) {
  const all_count = counts ? counts.draft + counts.unlisted + counts.live : undefined;
  const options: { status: PublicationStatus | undefined; label: string; count?: number }[] = [
    { status: undefined, label: "All", count: all_count },
    ...PUBLICATION_STATUSES.map((status) => ({ status, label: STATUS_LABEL[status], count: counts?.[status] })),
  ];

  return (
    <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1">
      {options.map((option) => {
        const on = option.status === value;
        return (
          <button
            key={option.label}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? undefined : option.status)}
            className={cn(
              "flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 text-sm",
              on ? "bg-accent-soft font-semibold text-accent" : "bg-transparent font-medium text-muted hover:bg-surface-2 hover:text-ink",
            )}
          >
            {option.label}
            {option.count !== undefined && <span className="text-xs tabular-nums opacity-70">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
