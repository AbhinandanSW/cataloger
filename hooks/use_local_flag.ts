"use client";

import { useCallback, useSyncExternalStore } from "react";

const EVENT = "local-flag-change";

function read(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

/**
 * A boolean remembered in this browser (e.g. "sidebar collapsed").
 * Server render and first paint use `false`, so there is no hydration mismatch.
 */
export function useLocalFlag(key: string): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(
    (on_change) => {
      window.addEventListener(EVENT, on_change);
      window.addEventListener("storage", on_change);
      return () => {
        window.removeEventListener(EVENT, on_change);
        window.removeEventListener("storage", on_change);
      };
    },
    () => read(key),
    () => false,
  );
  const set = useCallback(
    (v: boolean) => {
      try {
        localStorage.setItem(key, v ? "1" : "0");
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  return [value, set];
}
