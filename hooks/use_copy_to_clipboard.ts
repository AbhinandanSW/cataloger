"use client";

import { useCallback, useState } from "react";

/** `copy(text)` writes to the clipboard; `copied` is true for 1.5 s afterwards. */
export function useCopyToClipboard() {
  const [copied, set_copied] = useState(false);
  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      set_copied(true);
      setTimeout(() => set_copied(false), 1500);
    } catch {
      /* clipboard blocked: nothing to show */
    }
  }, []);
  return { copied, copy };
}
