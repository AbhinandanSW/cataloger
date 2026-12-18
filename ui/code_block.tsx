import type { HTMLAttributes } from "react";
import { cn } from "@/common/cn";

/** A dark block of code or a terminal command; long lines wrap instead of scrolling. */
export function CodeBlock({ className, ...rest }: HTMLAttributes<HTMLPreElement>) {
  return (
    <pre
      className={cn("m-0 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md bg-code px-3.5 py-3 font-mono text-[12.5px] leading-normal text-code-ink", className)}
      {...rest}
    />
  );
}
