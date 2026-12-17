import type { ReactNode } from "react";

/** A titled block inside a card, under a divider: password, schedule, short link. */
export function SettingBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3 text-sm">
      <b>{title}</b>
      {children}
    </div>
  );
}

/** A planned or active setting with its actions, on a soft green strip. */
export function SettingNote({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2.5 rounded-md bg-accent-soft px-2.5 py-2 font-semibold text-accent">
      <span>{children}</span>
      {actions && <span className="flex gap-3">{actions}</span>}
    </div>
  );
}
