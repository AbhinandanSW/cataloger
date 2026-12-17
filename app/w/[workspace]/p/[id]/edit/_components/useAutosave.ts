import { useCallback, useEffect, useRef, useState } from "react";
import { useEditorStore } from "@/hooks/useEditorStore";
import { saveOverlays } from "@/hooks/usePublications";
import type { PageOverlays } from "@/types/overlay";
import { ApiRequestError } from "@/utils/apiClient";
import { hotspotIssue } from "@/utils/hotspots";

/**
 * Saves changed pages' hotspots a moment after each edit and reports the save state.
 */

export type SaveState =
  "saved" | "saving" | "pending" | "invalid" | "error" | "conflict";

/** Saves dirty pages every second; blocks pages with incomplete hotspots; handles 409. */
export function useAutosave(
  publicationId: string,
  pageCount: number,
): SaveState {
  const [state, setState] = useState<SaveState>("saved");
  const inFlight = useRef(new Set<number>());

  const flush = useCallback(async () => {
    const s = useEditorStore.getState();
    const dirty = Object.keys(s.overlays)
      .map(Number)
      .filter((p) => s.overlays[p] !== s.saved[p]);
    if (dirty.length === 0) {
      if (inFlight.current.size === 0)
        setState((prev) =>
          prev === "conflict" || prev === "error" ? prev : "saved",
        );
      return;
    }

    let blocked = false;
    for (const page of dirty) {
      if (inFlight.current.has(page)) continue;
      const overlays: PageOverlays = s.overlays[page];
      if (overlays.items.some((h) => hotspotIssue(h, pageCount))) {
        blocked = true;
        continue;
      }
      inFlight.current.add(page);
      setState("saving");
      try {
        const res = await saveOverlays(
          publicationId,
          page,
          s.versions[page] ?? 0,
          overlays,
        );
        useEditorStore
          .getState()
          .markSaved(page, overlays, res.overlaysVersion);
        setState("saved");
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 409) {
          const d = err.details as
            { overlays: PageOverlays; version: number } | undefined;
          if (d)
            useEditorStore
              .getState()
              .replaceFromServer(page, d.overlays, d.version);
          setState("conflict");
        } else {
          setState("error");
        }
      } finally {
        inFlight.current.delete(page);
      }
    }
    if (blocked && inFlight.current.size === 0) setState("invalid");
  }, [publicationId, pageCount]);

  useEffect(() => {
    const t = setInterval(() => void flush(), 1000);
    return () => clearInterval(t);
  }, [flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      const s = useEditorStore.getState();
      if (Object.keys(s.overlays).some((p) => s.overlays[+p] !== s.saved[+p]))
        e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return state;
}
