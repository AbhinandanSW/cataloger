"use client";

import { create } from "zustand";
import { temporal } from "zundo";
import type { EditorPage } from "@/types/api";
import type { Hotspot, HotspotAction, HotspotActionType, PageOverlays, RectShape } from "@/types/overlay";

/**
 * Hotspot editor state.
 * - `overlays` (per page) is the only undoable part (zundo tracks it).
 * - `saved` holds the last overlays the server accepted per page; a page is dirty
 *   when overlays[p] !== saved[p] (reference compare), which works with undo/redo too.
 * - Drag/resize previews live in component state and are committed once on pointer-up,
 *   so one gesture = one undo step.
 */

export type Tool = "select" | HotspotActionType;

type EditorState = {
  publicationId: string | null;
  layout: "booklet" | "single";
  pages: Omit<EditorPage, "overlays" | "overlaysVersion">[];
  overlays: Record<number, PageOverlays>;
  saved: Record<number, PageOverlays>;
  versions: Record<number, number>;
  selected: { page: number; id: string } | null;
  tool: Tool;
  spread: number;

  load: (publication_id: string, pages: EditorPage[], layout: "booklet" | "single") => void;
  setTool: (tool: Tool) => void;
  setSpread: (index: number) => void;
  select: (sel: { page: number; id: string } | null) => void;
  addHotspot: (page: number, shape: RectShape, type: HotspotActionType) => string;
  updateHotspot: (page: number, id: string, patch: Partial<Omit<Hotspot, "id">>) => void;
  setAction: (page: number, id: string, action: HotspotAction) => void;
  removeHotspot: (page: number, id: string) => void;
  duplicateHotspot: (page: number, id: string) => void;
  markSaved: (page: number, overlays: PageOverlays, version: number) => void;
  replaceFromServer: (page: number, overlays: PageOverlays, version: number) => void;
};

const new_id = () => `hs_${Math.random().toString(36).slice(2, 10)}`;

/** Starting action for each tool. Some are incomplete on purpose (the editor flags them). */
export function default_action(type: HotspotActionType): HotspotAction {
  switch (type) {
    case "link":
      return { type, url: "https://", newTab: true };
    case "page":
      return { type, page: 1 };
    case "product":
      return { type, skus: [], open: "overlay" };
    case "image":
      return { type, assetId: "", alt: "", display: "click" };
    case "video":
      return { type, source: "youtube", url: "", display: "popup", autoplay: false };
    case "external":
      return { type, url: "https://" };
    case "slideshow":
      return { type, assetIds: [], intervalMs: 3000 };
    case "custom":
      return { type, key: "my_action", config: {} };
  }
}

const with_items = (o: PageOverlays | undefined, fn: (items: Hotspot[]) => Hotspot[]): PageOverlays => ({
  schemaVersion: 1,
  items: fn(o?.items ?? []),
});

export const useEditorStore = create<EditorState>()(
  temporal(
    (set, get) => ({
      publicationId: null,
      layout: "booklet",
      pages: [],
      overlays: {},
      saved: {},
      versions: {},
      selected: null,
      tool: "select",
      spread: 0,

      load: (publication_id, pages, layout) => {
        const overlays: Record<number, PageOverlays> = {};
        const versions: Record<number, number> = {};
        for (const p of pages) {
          overlays[p.pageNumber] = p.overlays;
          versions[p.pageNumber] = p.overlaysVersion;
        }
        set({
          publicationId: publication_id,
          layout,
          pages: pages.map((p) => ({ id: p.id, pageNumber: p.pageNumber, width: p.width, height: p.height, images: p.images })),
          overlays,
          saved: { ...overlays },
          versions,
          selected: null,
          tool: "select",
          spread: 0,
        });
        useEditorStore.temporal.getState().clear();
      },

      setTool: (tool) => set({ tool }),
      setSpread: (spread) => set({ spread, selected: null }),
      select: (selected) => set({ selected }),

      addHotspot: (page, shape, type) => {
        const id = new_id();
        const items = get().overlays[page]?.items ?? [];
        const z = items.reduce((m, h) => Math.max(m, h.zIndex), 0) + 1;
        set((s) => ({
          overlays: {
            ...s.overlays,
            [page]: with_items(s.overlays[page], (list) => [
              ...list,
              { id, shape, zIndex: z, style: { icon: "pulse" }, action: default_action(type) },
            ]),
          },
          selected: { page, id },
          tool: "select",
        }));
        return id;
      },

      updateHotspot: (page, id, patch) =>
        set((s) => ({
          overlays: {
            ...s.overlays,
            [page]: with_items(s.overlays[page], (list) => list.map((h) => (h.id === id ? { ...h, ...patch } : h))),
          },
        })),

      setAction: (page, id, action) => get().updateHotspot(page, id, { action }),

      removeHotspot: (page, id) =>
        set((s) => ({
          overlays: { ...s.overlays, [page]: with_items(s.overlays[page], (list) => list.filter((h) => h.id !== id)) },
          selected: s.selected?.id === id ? null : s.selected,
        })),

      duplicateHotspot: (page, id) => {
        const src = get().overlays[page]?.items.find((h) => h.id === id);
        if (!src || src.shape.kind !== "rect") return;
        const copy: Hotspot = {
          ...structuredClone(src),
          id: new_id(),
          shape: {
            ...src.shape,
            x: Math.min(src.shape.x + 0.02, 1 - src.shape.w),
            y: Math.min(src.shape.y + 0.02, 1 - src.shape.h),
          },
        };
        set((s) => ({
          overlays: { ...s.overlays, [page]: with_items(s.overlays[page], (list) => [...list, copy]) },
          selected: { page, id: copy.id },
        }));
      },

      markSaved: (page, overlays, version) =>
        set((s) => ({ saved: { ...s.saved, [page]: overlays }, versions: { ...s.versions, [page]: version } })),

      replaceFromServer: (page, overlays, version) =>
        set((s) => ({
          overlays: { ...s.overlays, [page]: overlays },
          saved: { ...s.saved, [page]: overlays },
          versions: { ...s.versions, [page]: version },
          selected: s.selected?.page === page ? null : s.selected,
        })),
    }),
    {
      partialize: (s) => ({ overlays: s.overlays }),
      // Only real hotspot changes create an undo step (not selection, tool or save bookkeeping).
      equality: (a, b) => a.overlays === b.overlays,
      limit: 100,
    },
  ),
);
