import type { ReactNode } from "react";
import { cn } from "@/common/cn";

/** The padded column every studio page sits in. */
export function StudioPage({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex max-w-[1320px] flex-col gap-5 p-4 min-[761px]:px-8 min-[761px]:pb-14 min-[761px]:pt-7", className)}>{children}</div>;
}
