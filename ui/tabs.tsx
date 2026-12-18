import Link from "next/link";
import { cn } from "@/common/cn";

export type TabLink = { href: string; label: string; active: boolean };

/**
 * Underlined section links under a page title. The bottom line is drawn inside the bar (not a
 * border the tabs overlap), so nothing overflows; on narrow screens it swipes sideways without
 * showing a scrollbar.
 */
export function TabLinks({ tabs, label = "Sections" }: { tabs: TabLink[]; label?: string }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-line)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className={cn(
            "flex h-10 flex-none items-center whitespace-nowrap border-b-2 px-3.5 font-medium no-underline",
            tab.active ? "border-orange font-semibold text-ink" : "border-transparent text-muted hover:text-ink",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

type SegmentedProps<V extends string> = {
  value: V;
  options: { value: V; label: string }[];
  onChange: (value: V) => void;
  label: string;
  size?: "sm" | "md";
};

/** A row of mutually exclusive buttons, e.g. "Grid | List" or "7 days | 30 days". */
export function Segmented<V extends string>({ value, options, onChange, label, size = "md" }: SegmentedProps<V>) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md bg-surface-2 p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "cursor-pointer rounded-[7px] border-0 bg-transparent font-medium text-muted transition-colors hover:text-ink",
            "aria-checked:bg-surface aria-checked:text-ink aria-checked:shadow-sm",
            size === "md" ? "h-8 px-3 text-sm" : "h-7 px-2.5 text-xs",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
