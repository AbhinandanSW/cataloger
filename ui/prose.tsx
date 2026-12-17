import type { HTMLAttributes } from "react";
import { cn } from "@/common/cn";

/** Running text with its paragraphs, sub-headings and inline code styled: docs and help pages. */
export function Prose({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3.5 text-sm leading-relaxed",
        "[&_h3]:mt-1 [&_h3]:text-sm [&_p]:m-0",
        "[&_:not(pre)>code]:rounded-[4px] [&_:not(pre)>code]:bg-surface-2 [&_:not(pre)>code]:px-[5px] [&_:not(pre)>code]:py-px [&_:not(pre)>code]:text-[12.5px] [&_:not(pre)>code]:break-words",
        className,
      )}
      {...rest}
    />
  );
}
