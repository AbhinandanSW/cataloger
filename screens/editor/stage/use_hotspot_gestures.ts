import { useRef, useState, type PointerEvent, type RefObject } from "react";
import { clamp01, normalize_rect, rect_from_points } from "@/common/geometry";
import { useEditorStore } from "@/stores/use_editor_store";
import type { Hotspot, RectShape } from "@/types/overlay";
import type { Corner } from "./hotspot_box";

type Gesture =
  | { kind: "draw"; start_x: number; start_y: number }
  | { kind: "move"; id: string; start_x: number; start_y: number; original: RectShape }
  | { kind: "resize"; id: string; corner: Corner; original: RectShape };

/** The shape on screen while a gesture runs; `id` is null for a hotspot being drawn. */
export type GesturePreview = { id: string | null; shape: RectShape };

/** Smaller than this (in page fractions) counts as a click: a default-sized box is placed. */
const MIN_DRAWN = 0.02;
const DEFAULT_BOX = { w: 0.2, h: 0.1 };

const same_rect = (a: RectShape, b: RectShape) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** A corner drag: the dragged corner follows the pointer, the opposite one stays. */
function resized(original: RectShape, corner: Corner, x: number, y: number) {
  const left = corner === "tl" || corner === "bl" ? x : original.x;
  const right = corner === "tr" || corner === "br" ? x : original.x + original.w;
  const top = corner === "tl" || corner === "tr" ? y : original.y;
  const bottom = corner === "bl" || corner === "br" ? y : original.y + original.h;
  return rect_from_points(left, top, right, bottom);
}

/**
 * Pointer handling for one page: with a drawing tool, drag to draw a hotspot; with Select,
 * press a hotspot to select it, drag to move it, or drag a corner to resize it. Changes reach
 * the store once, on release, so each gesture is one undo step.
 */
export function useHotspotGestures(page: RefObject<HTMLDivElement | null>, page_number: number, items: Hotspot[]) {
  const gesture = useRef<Gesture | null>(null);
  const [preview, set_preview_state] = useState<GesturePreview | null>(null);
  // Mirrors the preview synchronously, so pointer-up never reads a stale render on fast drags.
  const preview_ref = useRef<GesturePreview | null>(null);

  const set_preview = (next: GesturePreview | null) => {
    preview_ref.current = next;
    set_preview_state(next);
  };

  /** The pointer as a fraction of the page, clamped to it. */
  function point(event: PointerEvent) {
    const box = page.current!.getBoundingClientRect();
    return { x: clamp01((event.clientX - box.left) / box.width), y: clamp01((event.clientY - box.top) / box.height) };
  }

  function on_pointer_down(event: PointerEvent) {
    if (event.button !== 0) return;
    const { x, y } = point(event);
    const target = event.target as HTMLElement;
    const hotspot_id = target.closest<HTMLElement>("[data-hotspot]")?.dataset.hotspot;
    const corner = target.dataset.handle as Corner | undefined;
    const state = useEditorStore.getState();

    if (state.tool !== "select") {
      gesture.current = { kind: "draw", start_x: x, start_y: y };
      set_preview({ id: null, shape: { kind: "rect", x, y, w: 0, h: 0 } });
    } else if (hotspot_id) {
      const hotspot = items.find((item) => item.id === hotspot_id);
      if (!hotspot || hotspot.shape.kind !== "rect") return;
      state.select({ page: page_number, id: hotspot_id });
      gesture.current = corner
        ? { kind: "resize", id: hotspot_id, corner, original: hotspot.shape }
        : { kind: "move", id: hotspot_id, start_x: x, start_y: y, original: hotspot.shape };
    } else {
      state.select(null);
      return;
    }

    page.current!.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function on_pointer_move(event: PointerEvent) {
    const current = gesture.current;
    if (!current) return;
    const { x, y } = point(event);

    if (current.kind === "draw") {
      set_preview({ id: null, shape: rect_from_points(current.start_x, current.start_y, x, y) });
    } else if (current.kind === "move") {
      const { original } = current;
      set_preview({ id: current.id, shape: normalize_rect({ ...original, x: original.x + x - current.start_x, y: original.y + y - current.start_y }) });
    } else {
      set_preview({ id: current.id, shape: resized(current.original, current.corner, x, y) });
    }
  }

  function on_pointer_up() {
    const current = gesture.current;
    const shown = preview_ref.current;
    gesture.current = null;
    set_preview(null);
    if (!current || !shown) return;

    const state = useEditorStore.getState();
    if (current.kind === "draw") {
      if (state.tool === "select") return;
      const clicked = shown.shape.w < MIN_DRAWN || shown.shape.h < MIN_DRAWN;
      const shape = clicked
        ? normalize_rect({ kind: "rect", x: current.start_x - DEFAULT_BOX.w / 2, y: current.start_y - DEFAULT_BOX.h / 2, ...DEFAULT_BOX })
        : shown.shape;
      state.addHotspot(page_number, shape, state.tool);
    } else if (!same_rect(current.original, shown.shape)) {
      state.updateHotspot(page_number, current.id, { shape: shown.shape });
    }
  }

  function on_pointer_cancel() {
    gesture.current = null;
    set_preview(null);
  }

  return { preview, handlers: { onPointerDown: on_pointer_down, onPointerMove: on_pointer_move, onPointerUp: on_pointer_up, onPointerCancel: on_pointer_cancel } };
}
