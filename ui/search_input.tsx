import type { InputHTMLAttributes } from "react";
import { Search } from "lucide-react";
import { cn } from "@/common/cn";
import { Input } from "./field";

/** A search box with a magnifier. Give it an aria-label, since it has no visible label. */
export function SearchInput({ className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <label className={cn("relative block w-[260px] max-w-full", className)}>
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-[11px] top-1/2 -translate-y-1/2 text-faint" />
      <Input type="search" className="h-9 pl-[34px]" {...rest} />
    </label>
  );
}
