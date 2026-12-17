import type { ElementType, HTMLAttributes } from "react";
import { cn } from "@/common/cn";
import { GAPS, type Gap } from "./gap";

const COLUMNS = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  auto: "grid-cols-[repeat(auto-fill,minmax(220px,1fr))]",
};

type GridProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  /** Columns on wide screens; fewer on narrow ones. "auto" fits as many 220px cards as there is room for. */
  columns?: keyof typeof COLUMNS;
  gap?: Gap;
};

export function Grid({ as: Tag = "div", columns = 2, gap = 4, className, ...rest }: GridProps) {
  return <Tag className={cn("grid", COLUMNS[columns], GAPS[gap], className)} {...rest} />;
}
