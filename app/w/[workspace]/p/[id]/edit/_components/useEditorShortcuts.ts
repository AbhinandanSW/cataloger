import { useEffect } from "react";
import { useEditorStore, type Tool } from "@/hooks/useEditorStore";
import { normalizeRect, toSpreads } from "@/utils/geometry";

/**
 * Keyboard shortcuts: tools, undo/redo, delete, arrow-key nudging, page turning.
 */

const TOOL_KEYS: Record<string, Tool> = {
  v: "select",
  l: "link",
  j: "page",
  p: "product",
  i: "image",
  s: "slideshow",
  m: "video",
  x: "external",
  c: "custom",
};

export function useEditorShortcuts(pageCount: number) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]")) {
        if (e.key === "Escape") t.blur(); // leave the field so shortcuts work again
        return;
      }
      const s = useEditorStore.getState();
      const temporal = useEditorStore.temporal.getState();
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) temporal.redo();
        else temporal.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        temporal.redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "d" && s.selected) {
        e.preventDefault();
        s.duplicateHotspot(s.selected.page, s.selected.id);
        return;
      }
      if (mod) return;

      if ((e.key === "Delete" || e.key === "Backspace") && s.selected) {
        e.preventDefault();
        s.removeHotspot(s.selected.page, s.selected.id);
      } else if (e.key === "Escape") {
        s.select(null);
        s.setTool("select");
      } else if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        if (s.selected) nudge(s, e.shiftKey ? 0.01 : 0.002, 0);
        else s.setSpread(Math.min(s.spread + 1, spreadCount(pageCount) - 1));
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        if (s.selected) nudge(s, -(e.shiftKey ? 0.01 : 0.002), 0);
        else s.setSpread(Math.max(s.spread - 1, 0));
      } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && s.selected) {
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.002;
        nudge(s, 0, e.key === "ArrowUp" ? -step : step);
      } else if (TOOL_KEYS[e.key.toLowerCase()]) {
        s.setTool(TOOL_KEYS[e.key.toLowerCase()]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pageCount]);
}

function spreadCount(pageCount: number) {
  return toSpreads(pageCount, useEditorStore.getState().layout).length;
}

export function nudge(
  s: ReturnType<typeof useEditorStore.getState>,
  dx: number,
  dy: number,
) {
  if (!s.selected) return;
  const h = s.overlays[s.selected.page]?.items.find(
    (i) => i.id === s.selected!.id,
  );
  if (!h || h.shape.kind !== "rect") return;
  s.updateHotspot(s.selected.page, h.id, {
    shape: normalizeRect({ ...h.shape, x: h.shape.x + dx, y: h.shape.y + dy }),
  });
}
