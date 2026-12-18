import { cn } from "@/common/cn";
import { format_count, format_size } from "./format";

type UsageMeterProps = { label: string; used: number; max: number | null; storage?: boolean };

/** How much of one plan limit is used, as a number and a bar. */
export function UsageMeter({ label, used, max, storage }: UsageMeterProps) {
  const percent = max == null ? 4 : max === 0 ? 100 : Math.min(100, (used / max) * 100);
  const full = max != null && used >= max;
  const show = (value: number) => (storage ? format_size(value) : format_count(value));
  const limit = max == null ? "unlimited" : max === 0 ? "none included" : show(max);

  return (
    <div className="flex flex-col gap-[7px] rounded-md border border-line px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-2.5 text-sm">
        <span>{label}</span>
        <b className={cn("tabular-nums", full && "text-warn")}>
          {show(used)} <small className="font-medium text-muted">of {limit}</small>
        </b>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max ?? used} aria-valuenow={used} className="h-1.5 overflow-hidden rounded-[4px] bg-idle-soft">
        <i className={cn("block h-full", full ? "bg-warn" : "bg-accent")} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
