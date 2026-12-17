import type { ReactNode } from "react";
import { cn } from "@/common/cn";

type ActionRowProps = { title: ReactNode; description: ReactNode; danger?: boolean; children: ReactNode };

/** A bordered row: what an action does on the left, its button on the right. */
export function ActionRow({ title, description, danger, children }: ActionRowProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 rounded-md border border-line px-4 py-3.5",
        danger && "border-[color-mix(in_srgb,var(--color-bad)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-bad-soft)_60%,transparent)]",
      )}
    >
      <span className="flex flex-col gap-0.5">
        <b>{title}</b>
        <small className="text-[12.5px] text-muted">{description}</small>
      </span>
      {children}
    </div>
  );
}
