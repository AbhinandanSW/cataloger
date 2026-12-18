import { useEffect } from "react";
import { normalize_rect, to_spreads } from "@/common/geometry";
import { useEditorStore, type Tool } from "@/stores/use_editor_store";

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

/** Arrow keys move a hotspot by 0.2% of the page; with Shift by 1%. */
const NUDGE = 0.002;
const NUDGE_LARGE = 0.01;

type EditorState = ReturnType<typeof useEditorStore.getState>;

/** Moves the selected hotspot by a fraction of the page. */
function nudge(state: EditorState, dx: number, dy: number) {
  const selected = state.selected;
  if (!selected) return;
  const hotspot = state.overlays[selected.page]?.items.find((item) => item.id === selected.id);
  if (!hotspot || hotspot.shape.kind !== "rect") return;
  state.updateHotspot(selected.page, hotspot.id, { shape: normalize_rect({ ...hotspot.shape, x: hotspot.shape.x + dx, y: hotspot.shape.y + dy }) });
}

const is_typing = (target: HTMLElement) => Boolean(target.closest("input, textarea, select, [contenteditable=true]"));

/** Tools, undo and redo, delete and duplicate, arrow-key nudging, and turning pages. */
export function useEditorShortcuts(page_count: number) {
  useEffect(() => {
    function handle_key(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (is_typing(target)) {
        if (event.key === "Escape") target.blur(); // leave the field so shortcuts work again
        return;
      }

      const state = useEditorStore.getState();
      const history = useEditorStore.temporal.getState();
      const key = event.key.toLowerCase();
      const step = event.shiftKey ? NUDGE_LARGE : NUDGE;

      if (event.ctrlKey || event.metaKey) {
        if (key === "z" && event.shiftKey) history.redo();
        else if (key === "z") history.undo();
        else if (key === "y") history.redo();
        else if (key === "d" && state.selected) state.duplicateHotspot(state.selected.page, state.selected.id);
        else return;
        event.preventDefault();
        return;
      }

      const last_spread = to_spreads(page_count, state.layout).length - 1;

      if ((event.key === "Delete" || event.key === "Backspace") && state.selected) {
        event.preventDefault();
        state.removeHotspot(state.selected.page, state.selected.id);
      } else if (event.key === "Escape") {
        state.select(null);
        state.setTool("select");
      } else if (event.key === "ArrowRight" || event.key === "PageDown") {
        event.preventDefault();
        if (state.selected) nudge(state, step, 0);
        else state.setSpread(Math.min(state.spread + 1, last_spread));
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        if (state.selected) nudge(state, -step, 0);
        else state.setSpread(Math.max(state.spread - 1, 0));
      } else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && state.selected) {
        event.preventDefault();
        nudge(state, 0, event.key === "ArrowUp" ? -step : step);
      } else if (TOOL_KEYS[key]) {
        state.setTool(TOOL_KEYS[key]);
      }
    }

    window.addEventListener("keydown", handle_key);
    return () => window.removeEventListener("keydown", handle_key);
  }, [page_count]);
}
