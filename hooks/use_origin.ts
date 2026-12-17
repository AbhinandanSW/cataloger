"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * This site's origin (https://…), for showing copyable URLs. Empty during server rendering and
 * hydration, so the first client render matches the server's HTML; then the real value.
 */
export function useOrigin(): string {
  return useSyncExternalStore(noop, () => window.location.origin, () => "");
}
