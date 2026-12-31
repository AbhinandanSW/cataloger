import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "@/common/cn";

/** A data table inside a rounded panel. Wide tables scroll sideways instead of squashing. */
export function Table({ className, ...rest }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-sm [scrollbar-width:thin]">
      <table className={cn("w-full min-w-[640px] border-collapse text-sm", className)} {...rest} />
    </div>
  );
}

export function TableHead({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("bg-surface-2 text-left", className)} {...rest} />;
}

export function TableBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody {...props} />;
}

export function TableRow({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("border-t border-line first:border-t-0 [tbody_&]:hover:bg-surface-2/60", className)} {...rest} />;
}

export function TableHeader({ className, align = "left", ...rest }: ThHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right" }) {
  return (
    <th
      scope="col"
      className={cn(
        "h-10 whitespace-nowrap px-4 text-2xs font-semibold uppercase tracking-wider text-faint",
        align === "right" && "text-right",
        className,
      )}
      {...rest}
    />
  );
}

export function TableCell({ className, align = "left", ...rest }: TdHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right" }) {
  return <td className={cn("px-4 py-3 align-middle", align === "right" && "text-right tabular-nums", className)} {...rest} />;
}
