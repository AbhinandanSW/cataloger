import type { ReactNode } from "react";
import { cn } from "@/common/cn";
import { Box } from "./box";

type StatProps = { label: ReactNode; value: ReactNode; sub?: ReactNode; size?: "md" | "lg"; className?: string };

/** A headline number in a card: small label, the value, a line of context. */
export function Stat({ label, value, sub, size = "lg", className }: StatProps) {
  return (
    <Box className={cn("flex min-w-0 flex-col gap-1 px-[18px] py-4", className)}>
      <small className="text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">{label}</small>
      <b className={cn("font-semibold tabular-nums", size === "lg" ? "text-[28px] tracking-[-0.02em]" : "text-xl")}>{value}</b>
      {sub && <span className="text-[12.5px] text-muted">{sub}</span>}
    </Box>
  );
}
