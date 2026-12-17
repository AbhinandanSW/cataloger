"use client";

import { useCopyToClipboard } from "@/hooks/use_copy_to_clipboard";
import { Button } from "@/ui";

/** A read-only value (an id, an address, a key) with a Copy button. */
export function CopyField({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  const { copied, copy } = useCopyToClipboard();

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <div className="flex min-w-0 items-center gap-2 rounded-md bg-surface-2 py-1 pl-3 pr-1">
        <code className={mono ? "min-w-0 flex-1 truncate font-mono text-[12.5px]" : "min-w-0 flex-1 truncate font-sans"}>{value}</code>
        <Button size="sm" onClick={() => void copy(value)} aria-label={`Copy ${label}`}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
