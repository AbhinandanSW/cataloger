"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { FormError } from "@/components/form_error";
import { click_select, move_ids, same_order } from "@/common/page_order";
import { useReorderPages } from "@/hooks/queries/use_page_manager";
import { useUnsavedChangesWarning } from "@/hooks/use_unsaved_changes_warning";
import { useGridWindow } from "@/hooks/use_windowing";
import type { EditorPage, PublicationDetail } from "@/types/api";
import { PdfDialog } from "../pdf_dialog";
import { BoardToolbar } from "./board_toolbar";
import { DeletePagesDialog } from "./delete_pages_dialog";
import { DragGhost } from "./drag_ghost";
import { CARD_HEIGHT, CARD_STRIDE, GRID_PAD_Y, PageCard } from "./page_card";
import { usePageDrag } from "./use_page_drag";

type Dialog = { kind: "add"; after: number } | { kind: "replace" } | { kind: "save" } | null;

type BoardProps = { ws: string; publication: PublicationDetail; pages: EditorPage[]; editable: boolean };

/**
 * The page grid: select pages, drag them into a new order or delete them, then save it all at
 * once. Only the rows on screen are rendered, so very long PDFs stay fast.
 */
export function Board({ ws, publication, pages, editable }: BoardProps) {
  const server_order = useMemo(() => pages.map((page) => page.id), [pages]);
  const by_id = useMemo(() => new Map(pages.map((page) => [page.id, page])), [pages]);
  const original_number = useMemo(() => new Map(pages.map((page) => [page.id, page.pageNumber])), [pages]);

  const [order, set_order] = useState(server_order);
  const [selected, set_selected] = useState<Set<string>>(new Set());
  const [anchor, set_anchor] = useState<string | null>(null);
  const [dialog, set_dialog] = useState<Dialog>(null);
  const grid = useRef<HTMLDivElement>(null);
  const reorder = useReorderPages(ws, publication.id);

  const deleted = server_order.filter((id) => !order.includes(id));
  const dirty = !same_order(order, server_order);
  const can_insert = editable && !dirty;
  useUnsavedChangesWarning(dirty);

  const window_of = useGridWindow(grid, order.length + (can_insert ? 1 : 0), { minColumn: 132, columnGap: 26, rowStride: CARD_STRIDE, padX: 40 });

  const drag = usePageDrag({
    grid,
    order,
    selected,
    enabled: editable,
    onSelect: (ids, pressed) => {
      set_selected(ids);
      set_anchor(pressed);
    },
    onDrop: (ids, gap) => set_order(move_ids(order, ids, gap)),
  });

  const clear = () => set_selected(new Set());

  function click_card(event: MouseEvent, id: string) {
    if (drag.consumeDropClick()) return;
    const next = click_select(order, selected, anchor, id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
    set_selected(next.selected);
    set_anchor(next.anchor);
  }

  function remove_selected() {
    // At least one page must stay.
    if (selected.size === 0 || selected.size >= order.length) return;
    set_order(order.filter((id) => !selected.has(id)));
    clear();
  }

  const move_selected_to = (gap: number) => {
    if (selected.size) set_order(move_ids(order, selected, gap));
  };

  function handle_key_down(event: KeyboardEvent) {
    if (!editable) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      set_selected(new Set(order));
    } else if (event.key === "Escape") {
      clear();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      remove_selected();
    }
  }

  async function save() {
    await reorder.mutateAsync(order);
    set_dialog(null);
  }

  const visible = order.slice(window_of.start, Math.min(window_of.end, order.length));
  const ghost_page = drag.ghost && by_id.get(drag.ghost.id);

  return (
    <>
      <BoardToolbar
        count={order.length}
        selected={selected.size}
        editable={editable}
        dirty={dirty}
        saving={reorder.isPending}
        onSelectAll={() => set_selected(new Set(order))}
        onClear={clear}
        onMoveToStart={() => move_selected_to(0)}
        onMoveToEnd={() => move_selected_to(order.length)}
        onDelete={remove_selected}
        onReplace={() => set_dialog({ kind: "replace" })}
        onAdd={() => set_dialog({ kind: "add", after: order.length })}
        onDiscard={() => {
          set_order(server_order);
          clear();
        }}
        onSave={() => (deleted.length ? set_dialog({ kind: "save" }) : save().catch(() => {}))}
      />
      {dialog?.kind !== "save" && <FormError error={reorder.error} />}

      <div
        ref={grid}
        role="listbox"
        aria-label="Pages"
        aria-multiselectable="true"
        tabIndex={0}
        onKeyDown={handle_key_down}
        onClick={(event) => event.target === event.currentTarget && clear()}
        style={{
          gridTemplateColumns: `repeat(${window_of.columns}, minmax(0, 1fr))`,
          paddingTop: GRID_PAD_Y + window_of.padTop,
          paddingBottom: GRID_PAD_Y + window_of.padBottom,
        }}
        className="grid select-none gap-x-[26px] gap-y-[22px] rounded-lg border border-line bg-surface-2 px-5 outline-none focus-visible:border-accent"
      >
        {visible.map((id, offset) => {
          const index = window_of.start + offset;
          return (
            <PageCard
              key={id}
              page={by_id.get(id)!}
              index={index}
              originalNumber={original_number.get(id)}
              selected={selected.has(id)}
              dragging={Boolean(drag.dragging?.has(id))}
              dropBefore={drag.dropGap === index}
              dropAfter={drag.dropGap === index + 1 && index === order.length - 1}
              editable={editable}
              canInsert={can_insert}
              onPointerDown={(event) => drag.onPointerDown(event, id)}
              onClick={(event) => editable && click_card(event, id)}
              onInsert={() => set_dialog({ kind: "add", after: index })}
            />
          );
        })}

        {can_insert && window_of.end > order.length && (
          <button
            type="button"
            onClick={() => set_dialog({ kind: "add", after: order.length })}
            style={{ height: CARD_HEIGHT }}
            className="box-border flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[10px] border-2 border-dashed border-line-strong bg-transparent text-sm font-semibold text-muted hover:border-accent hover:bg-surface hover:text-accent"
          >
            <span className="text-[26px] leading-none">+</span>
            Add pages
          </button>
        )}
      </div>

      {editable && (
        <p className="text-[12.5px] text-muted">
          Tip: hover between two pages and click <b>+</b> to add pages there. Hotspots, page jumps and the table of contents move with their pages.
        </p>
      )}
      {drag.ghost && <DragGhost x={drag.ghost.x} y={drag.ghost.y} thumb={ghost_page?.images?.thumb} count={drag.ghost.count} />}

      {dialog?.kind === "add" && <PdfDialog key="add" ws={ws} publication={publication} mode="insert" after={dialog.after} onClose={() => set_dialog(null)} />}
      {dialog?.kind === "replace" && <PdfDialog key="replace" ws={ws} publication={publication} mode="replace" after={0} onClose={() => set_dialog(null)} />}
      <DeletePagesDialog
        open={dialog?.kind === "save"}
        pageNumbers={deleted.map((id) => original_number.get(id))}
        saving={reorder.isPending}
        error={reorder.error}
        onSave={() => save().catch(() => {})}
        onClose={() => set_dialog(null)}
      />
    </>
  );
}
