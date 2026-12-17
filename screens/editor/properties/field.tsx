import type { ReactNode } from "react";
import { cn } from "@/common/cn";

/** A label above whatever control or picker is passed as children, with an optional hint below. */
export function PanelField({ label, hint, className, children }: { label: ReactNode; hint?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[12.5px] font-medium text-accent">{label}</span>
      {children}
      {hint && <small className="text-xs text-muted">{hint}</small>}
    </div>
  );
}

/** Returns a copy of the list with two items swapped (used to move an item up). */
export const swap = <T,>(list: T[], a: number, b: number) => {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
};

/** The small "move up" and "remove" buttons at the end of a row in an ordered list. */
export function RowButtons({ move_label, remove_label, can_move_up, on_move_up, on_remove }: { move_label: string; remove_label: string; can_move_up: boolean; on_move_up: () => void; on_remove: () => void }) {
  const button = "size-6 cursor-pointer rounded-md border-0 bg-transparent text-muted enabled:hover:bg-accent-soft enabled:hover:text-accent disabled:cursor-default disabled:opacity-30";
  return (
    <span className="flex">
      <button type="button" aria-label={move_label} disabled={!can_move_up} onClick={on_move_up} className={button}>
        ↑
      </button>
      <button type="button" aria-label={remove_label} onClick={on_remove} className={button}>
        ×
      </button>
    </span>
  );
}

/** The bordered row used for a chosen asset, a slide or a product. */
export const ROW_CLASS = "flex items-center gap-2 rounded-lg border border-line bg-paper p-1.5";
