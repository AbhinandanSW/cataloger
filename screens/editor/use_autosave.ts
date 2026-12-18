import { useCallback, useEffect, useRef, useState } from "react";
import { ApiRequestError } from "@/common/api_client";
import { hotspot_issue } from "@/common/hotspots";
import { useEditorStore } from "@/stores/use_editor_store";
import { save_overlays } from "@/hooks/queries/use_publications";
import { useUnsavedChangesWarning } from "@/hooks/use_unsaved_changes_warning";
import type { PageOverlays } from "@/types/overlay";

export type SaveState = "saved" | "saving" | "pending" | "invalid" | "error" | "conflict";

const SAVE_EVERY_MS = 1000;

/** Pages whose hotspots differ from what the server has. */
function dirty_pages() {
  const state = useEditorStore.getState();
  return Object.keys(state.overlays)
    .map(Number)
    .filter((page) => state.overlays[page] !== state.saved[page]);
}

/** True while any page has unsaved hotspots. */
export const useHasUnsavedPages = () => useEditorStore((state) => Object.keys(state.overlays).some((page) => state.overlays[+page] !== state.saved[+page]));

/**
 * Saves changed pages every second and reports how it went. Pages with an unfinished hotspot
 * wait until it is fixed; a page changed elsewhere (409) is reloaded from the server.
 */
export function useAutosave(publication_id: string, page_count: number): SaveState {
  const [state, set_state] = useState<SaveState>("saved");
  const in_flight = useRef(new Set<number>());
  useUnsavedChangesWarning(useHasUnsavedPages());

  const flush = useCallback(async () => {
    const pages = dirty_pages();
    if (pages.length === 0) {
      // Keep showing a conflict or error until the next successful save.
      if (in_flight.current.size === 0) set_state((previous) => (previous === "conflict" || previous === "error" ? previous : "saved"));
      return;
    }

    const store = useEditorStore.getState();
    let blocked = false;

    for (const page of pages) {
      if (in_flight.current.has(page)) continue;
      const overlays: PageOverlays = store.overlays[page];
      if (overlays.items.some((hotspot) => hotspot_issue(hotspot, page_count))) {
        blocked = true;
        continue;
      }

      in_flight.current.add(page);
      set_state("saving");
      try {
        const saved = await save_overlays(publication_id, page, store.versions[page] ?? 0, overlays);
        useEditorStore.getState().markSaved(page, overlays, saved.overlaysVersion);
        set_state("saved");
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 409) {
          const server = error.details as { overlays: PageOverlays; version: number } | undefined;
          if (server) useEditorStore.getState().replaceFromServer(page, server.overlays, server.version);
          set_state("conflict");
        } else {
          set_state("error");
        }
      } finally {
        in_flight.current.delete(page);
      }
    }

    if (blocked && in_flight.current.size === 0) set_state("invalid");
  }, [publication_id, page_count]);

  useEffect(() => {
    const timer = setInterval(() => void flush(), SAVE_EVERY_MS);
    return () => clearInterval(timer);
  }, [flush]);

  return state;
}
