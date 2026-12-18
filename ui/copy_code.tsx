"use client";

import { useCopyToClipboard } from "@/hooks/use_copy_to_clipboard";
import { Button } from "./button";

/** A titled code example with a copy button. */
export function CopyCode({ title, code }: { title: string; code: string }) {
  const { copied, copy } = useCopyToClipboard();

  return (
    <figure className="m-0 overflow-hidden rounded-md border border-[#262626] bg-[#111111]">
      <figcaption className="flex items-center justify-between bg-[#1a1a1a] py-1 pl-3.5 pr-1.5 text-xs font-semibold text-[#a6a6a6]">
        <span>{title}</span>
        <Button size="sm" variant="ghost" onClick={() => void copy(code)} aria-label={`Copy: ${title}`} className="text-[#f3f3f3] hover:bg-white/10 hover:text-white">
          {copied ? "Copied" : "Copy"}
        </Button>
      </figcaption>
      <pre className="m-0 whitespace-pre-wrap p-3.5 font-mono text-[12.5px] leading-relaxed text-[#f3f3f3] [overflow-wrap:anywhere]">{code}</pre>
    </figure>
  );
}
