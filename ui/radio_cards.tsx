"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/common/cn";

export type RadioCardOption<V extends string> = {
  value: V;
  label: string;
  description?: string;
  badge?: string;
  icon?: ReactNode;
};

type RadioCardsProps<V extends string> = {
  legend: string;
  value: V;
  options: RadioCardOption<V>[];
  onChange: (value: V) => void;
  disabled?: boolean;
  /** Side by side instead of stacked. */
  columns?: 1 | 2;
};

/** Large radio options: native radios with a card look. */
export function RadioCards<V extends string>({ legend, value, options, onChange, disabled, columns = 1 }: RadioCardsProps<V>) {
  const name = useId();

  return (
    <fieldset disabled={disabled} className={cn("group m-0 grid gap-2 border-0 p-0", columns === 2 && "grid-cols-2")}>
      <legend className="sr-only">{legend}</legend>

      {options.map((option) => {
        const on = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 transition-colors focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-accent",
              "group-disabled:cursor-not-allowed group-disabled:opacity-60",
              on ? "border-accent bg-accent-soft" : "border-line-strong bg-surface hover:border-faint",
            )}
          >
            <input type="radio" name={name} value={option.value} checked={on} onChange={() => onChange(option.value)} className="sr-only" />
            <span
              aria-hidden="true"
              className={cn(
                "size-[18px] flex-none rounded-full border-2",
                on ? "border-accent bg-accent shadow-[inset_0_0_0_3px_var(--color-surface)]" : "border-line-strong bg-surface",
              )}
            />
            {option.icon}
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-2 font-semibold">
                {option.label}
                {option.badge && <span className="rounded-full bg-accent px-2 text-[11px] font-semibold text-accent-ink">{option.badge}</span>}
              </span>
              {option.description && <span className="text-[12.5px] text-muted">{option.description}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
