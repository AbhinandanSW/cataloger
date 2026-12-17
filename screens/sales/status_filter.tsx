import { cn } from "@/common/cn";
import { ORDER_STATUSES, type OrderStatus } from "@/types/enums";
import { STATUS_LABELS } from "./order_status";

type StatusFilterProps = {
  value: OrderStatus | "";
  counts?: Record<OrderStatus, number>;
  onChange: (status: OrderStatus | "") => void;
};

/** "All" plus one button per status, each with how many orders it has. */
export function StatusFilter({ value, counts, onChange }: StatusFilterProps) {
  const all = counts ? Object.values(counts).reduce((sum, count) => sum + count, 0) : 0;
  const options: { value: OrderStatus | ""; label: string; count: number }[] = [
    { value: "", label: "All", count: all },
    ...ORDER_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status], count: counts?.[status] ?? 0 })),
  ];

  return (
    <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.label}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn("h-8 cursor-pointer rounded-md border-0 px-3 text-sm", on ? "bg-accent-soft font-semibold text-accent" : "bg-transparent font-medium text-muted hover:bg-surface-2 hover:text-ink")}
          >
            {option.label} <span className={cn("ml-1 tabular-nums", !on && "text-faint")}>{option.count}</span>
          </button>
        );
      })}
    </div>
  );
}
