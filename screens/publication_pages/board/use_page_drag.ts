import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { scroll_parent } from "@/hooks/use_windowing";

/** How far the pointer must travel before a press becomes a drag. */
const DRAG_THRESHOLD = 6;
/** Distance from the scroller's edge at which dragging scrolls it. */
const SCROLL_EDGE = 70;

type Ghost = { x: number; y: number; id: string; count: number };

type PageDragOptions = {
  grid: RefObject<HTMLDivElement | null>;
  order: string[];
  selected: Set<string>;
  enabled: boolean;
  /** The pressed page was not selected: it becomes the selection. */
  onSelect: (ids: Set<string>, anchor: string) => void;
  onDrop: (ids: Set<string>, gap: number) => void;
};

/**
 * Drag and drop of pages with pointer events (mouse, pen and touch alike). A press that moves a
 * few pixels becomes a drag of the selection, or of the pressed page when it is not selected.
 * The gap under the pointer is the drop target; near the edges the scroller follows.
 */
export function usePageDrag({ grid, order, selected, enabled, onSelect, onDrop }: PageDragOptions) {
  const [dragging, set_dragging] = useState<Set<string> | null>(null);
  const [drop_gap, set_drop_gap] = useState<number | null>(null);
  const [ghost, set_ghost] = useState<Ghost | null>(null);
  // The click that follows a drop must not change the selection.
  const just_dropped = useRef(false);

  /** The gap index under a point: before the card's middle is before it, else after. */
  function gap_at(x: number, y: number, current: number | null): number | null {
    const card = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-index]");
    if (card) {
      const index = Number(card.dataset.index);
      const box = card.getBoundingClientRect();
      return x < box.left + box.width / 2 ? index : index + 1;
    }

    const area = grid.current?.getBoundingClientRect();
    if (area && x >= area.left && x <= area.right && y >= area.top && y <= area.bottom) {
      // Empty space after the last card: the end of the last row, or below it.
      const last = grid.current?.querySelector<HTMLElement>(`[data-index="${order.length - 1}"]`)?.getBoundingClientRect();
      if (last && (y > last.bottom || (y >= last.top && x > last.right))) return order.length;
    }
    return current;
  }

  function on_pointer_down(event: ReactPointerEvent, id: string) {
    if (!enabled || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;

    const start_x = event.clientX;
    const start_y = event.clientY;
    const scroller = scroll_parent(grid.current);
    let moving: Set<string> | null = null;
    let gap: number | null = null;
    let last_y = start_y;
    let frame = 0;

    const auto_scroll = () => {
      const bounds = scroller?.getBoundingClientRect();
      const top = bounds ? bounds.top : 0;
      const bottom = bounds ? bounds.bottom : window.innerHeight;
      const target = scroller ?? document.scrollingElement;
      if (last_y < top + SCROLL_EDGE) target?.scrollBy(0, -14);
      else if (last_y > bottom - SCROLL_EDGE) target?.scrollBy(0, 14);
      frame = requestAnimationFrame(auto_scroll);
    };

    const move = (move_event: PointerEvent) => {
      if (!moving) {
        if (Math.hypot(move_event.clientX - start_x, move_event.clientY - start_y) < DRAG_THRESHOLD) return;
        moving = selected.has(id) ? new Set(selected) : new Set([id]);
        if (!selected.has(id)) onSelect(moving, id);
        set_dragging(moving);
        document.body.classList.add("is-grabbing");
        frame = requestAnimationFrame(auto_scroll);
      }
      move_event.preventDefault();
      last_y = move_event.clientY;
      gap = gap_at(move_event.clientX, move_event.clientY, gap);
      set_drop_gap(gap);
      set_ghost({ x: move_event.clientX, y: move_event.clientY, id: moving.has(id) ? id : [...moving][0], count: moving.size });
    };

    const end = (drop: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", on_up);
      window.removeEventListener("pointercancel", on_cancel);
      cancelAnimationFrame(frame);
      document.body.classList.remove("is-grabbing");
      if (moving) {
        // A click may follow this pointerup (same element) or not (dropped elsewhere): ignore
        // it if it comes, and forget about it right after either way.
        just_dropped.current = true;
        setTimeout(() => (just_dropped.current = false), 0);
        if (drop && gap != null) onDrop(moving, gap);
      }
      set_dragging(null);
      set_drop_gap(null);
      set_ghost(null);
    };
    const on_up = () => end(true);
    const on_cancel = () => end(false);

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", on_up);
    window.addEventListener("pointercancel", on_cancel);
  }

  /** True once for the click that ends a drag. */
  function consume_drop_click() {
    if (!just_dropped.current) return false;
    just_dropped.current = false;
    return true;
  }

  return { dragging, dropGap: drop_gap, ghost, onPointerDown: on_pointer_down, consumeDropClick: consume_drop_click };
}
