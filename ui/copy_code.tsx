"use client";

import { useCopyToClipboard } from "@/hooks/use_copy_to_clipboard";
import { Button } from "./button";

/** A titled code example with a copy button. */
export function CopyCode({ title, code }: { title: string; code: string }) {
  const { copied, copy } = useCopyToClipboard();

  return (
    <figure className="m-0 overflow-hidden rounded-md border border-[#1d2a23] bg-[#0f1712]">
      <figcaption className="flex items-center justify-between bg-[#16211b] py-1 pl-3.5 pr-1.5 text-xs font-semibold text-[#9fbcaa]">
        <span>{title}</span>
        <Button size="sm" variant="ghost" onClick={() => void copy(code)} aria-label={`Copy: ${title}`} className="text-[#d8f3e2]">
          {copied ? "Copied" : "Copy"}
        </Button>
      </figcaption>
      <pre className="m-0 overflow-x-auto p-3.5 font-mono text-[12.5px] leading-relaxed text-[#d8f3e2]">{code}</pre>
    </figure>
  );
}
