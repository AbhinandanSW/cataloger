"use client";

import { useCallback, useState } from "react";

/** `copy(text)` writes to the clipboard; `copied` is true for 1.5 s afterwards. */
export function useCopyToClipboard() {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: nothing to show */
    }
  }, []);
  return { copied, copy };
}
