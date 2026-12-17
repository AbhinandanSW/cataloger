import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/common/cn";

/** Turning circle for work in progress. */
export function Spinner({ className, label = "Loading" }: { className?: string; label?: string }) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn("inline-block size-4 animate-spin rounded-full border-2 border-line-strong border-t-accent", className)}
    />
  );
}

/** Grey placeholder block while content loads. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block animate-shimmer rounded-md bg-surface-2", className)} />;
}

/** Thin bar showing how much of something is done (0–1). */
export function ProgressBar({ value, label, className }: { value: number; label: string; className?: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-1.5 overflow-hidden rounded-full bg-line", className)}
    >
      <div className="h-full bg-mint transition-[width] duration-300" style={{ width: `${percent}%` }} />
    </div>
  );
}

type AlertTone = "bad" | "warn" | "ok" | "info";

const ALERT_TONES: Record<AlertTone, string> = {
  bad: "border-bad/25 bg-bad-soft text-bad",
  warn: "border-warn/25 bg-warn-soft text-warn",
  ok: "border-ok/25 bg-ok-soft text-ok",
  info: "border-accent-soft-2 bg-accent-soft text-accent",
};

type AlertProps = HTMLAttributes<HTMLDivElement> & { tone?: AlertTone; title?: ReactNode; action?: ReactNode };

/** A message box: errors above forms, warnings about limits, confirmations. */
export function Alert({ tone = "info", title, action, className, children, ...rest }: AlertProps) {
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-md border px-3 py-2.5 text-sm", ALERT_TONES[tone], className)}
      {...rest}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {title && <strong className="font-semibold">{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}
