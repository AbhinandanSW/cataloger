"use client";

import { useEffect, useState } from "react";

/** `value`, updated only after it stopped changing for `ms` milliseconds. */
export function useDebouncedValue<T>(value: T, ms: number): T {
  const [debounced, set_debounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set_debounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}
