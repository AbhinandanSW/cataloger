import { cn } from "@/common/cn";

type FilterChipsProps<V> = {
  label: string;
  value: V;
  options: readonly { value: V; label: string }[];
  onChange: (value: V) => void;
};

/** A row of pill buttons choosing one filter, e.g. "All · Images · Videos". */
export function FilterChips<V>({ label, value, options, onChange }: FilterChipsProps<V>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.label}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-8 cursor-pointer rounded-full border px-3.5 text-sm font-semibold",
              on ? "border-accent bg-accent-soft text-accent" : "border-line-strong bg-surface text-ink hover:border-faint",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
