import { Check } from "lucide-react";
import { cn } from "@/common/cn";
import { STEPS } from "./draft";

/** The builder's steps as pills; any step can be opened at any time. */
export function StepList({ step, onStep }: { step: number; onStep: (step: number) => void }) {
  return (
    <ol className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {STEPS.map((label, index) => {
        const current = index === step;
        const done = index < step;
        return (
          <li key={label}>
            <button
              type="button"
              aria-current={current ? "step" : undefined}
              onClick={() => onStep(index)}
              className={cn(
                "flex h-9 cursor-pointer items-center gap-2 rounded-full border bg-surface pl-1.5 pr-3.5 text-[13.5px]",
                current ? "border-accent font-semibold text-ink" : "border-line font-medium text-muted",
              )}
            >
              <span className={cn("grid size-6 place-items-center rounded-full text-xs font-semibold", current ? "bg-accent text-accent-ink" : done ? "bg-accent-soft text-accent" : "bg-surface-2")}>
                {done ? <Check size={13} strokeWidth={3} /> : index + 1}
              </span>
              {label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
