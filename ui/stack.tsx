import type { ElementType, HTMLAttributes } from "react";
import { cn } from "@/common/cn";
import { GAPS, type Gap } from "./gap";

const ALIGN = { start: "items-start", center: "items-center", end: "items-end", stretch: "items-stretch", baseline: "items-baseline" };
const JUSTIFY = { start: "justify-start", center: "justify-center", end: "justify-end", between: "justify-between" };

type StackProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  /** Column (default) or row. */
  direction?: "column" | "row";
  gap?: Gap;
  align?: keyof typeof ALIGN;
  justify?: keyof typeof JUSTIFY;
  wrap?: boolean;
};

/** Children in a column or a row with even spacing. */
export function Stack({ as: Tag = "div", direction = "column", gap = 4, align, justify, wrap, className, ...rest }: StackProps) {
  return (
    <Tag
      className={cn(
        "flex min-w-0",
        direction === "column" ? "flex-col" : "flex-row",
        GAPS[gap],
        align && ALIGN[align],
        justify && JUSTIFY[justify],
        wrap && "flex-wrap",
        className,
      )}
      {...rest}
    />
  );
}

/** A row of items, vertically centred. */
export function Row(props: Omit<StackProps, "direction">) {
  return <Stack direction="row" align="center" gap={2} {...props} />;
}
