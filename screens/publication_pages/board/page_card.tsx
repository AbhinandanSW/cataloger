import type { MouseEvent, PointerEvent } from "react";
import { cn } from "@/common/cn";
import type { EditorPage } from "@/types/api";

/** Card height + row gap, and the grid's vertical padding, for the windowed grid. */
export const CARD_HEIGHT = 214;
export const CARD_STRIDE = CARD_HEIGHT + 22;
export const GRID_PAD_Y = 18;

/** A green bar in the gap before or after the card, where dropped pages will go. */
const DROP_BEFORE = "before:absolute before:inset-y-1.5 before:-left-4 before:w-1 before:rounded-[2px] before:bg-accent before:shadow-[0_0_0_3px_var(--color-accent-soft)] before:content-['']";
const DROP_AFTER = "after:absolute after:inset-y-1.5 after:-right-4 after:w-1 after:rounded-[2px] after:bg-accent after:shadow-[0_0_0_3px_var(--color-accent-soft)] after:content-['']";

type PageCardProps = {
  page: EditorPage;
  index: number;
  /** Where the page was before unsaved moves. */
  originalNumber?: number;
  selected: boolean;
  dragging: boolean;
  dropBefore: boolean;
  dropAfter: boolean;
  editable: boolean;
  /** Shows the "+" in the gap before the card. */
  canInsert: boolean;
  onPointerDown: (event: PointerEvent) => void;
  onClick: (event: MouseEvent) => void;
  onInsert: () => void;
};

/** One page in the board: thumbnail, hotspot count, number, and where it was before moving. */
export function PageCard(props: PageCardProps) {
  const { page, index, originalNumber, selected, dragging, dropBefore, dropAfter, editable, canInsert } = props;
  const hotspots = page.overlays.items.length;
  const moved = originalNumber !== index + 1;
  const insert_label = index === 0 ? "Add pages at the start" : `Add pages after page ${index}`;

  return (
    <div
      role="option"
      aria-selected={selected}
      aria-label={`Page ${index + 1}`}
      data-index={index}
      onPointerDown={props.onPointerDown}
      onClick={props.onClick}
      style={{ height: CARD_HEIGHT }}
      className={cn(
        "group relative box-border flex cursor-pointer flex-col items-center gap-1.5 rounded-[10px] border-2 border-transparent p-2 hover:bg-surface",
        editable && "cursor-grab touch-pan-y",
        selected && "border-accent bg-accent-soft hover:bg-accent-soft",
        dragging && "opacity-35",
        dropBefore && DROP_BEFORE,
        dropAfter && DROP_AFTER,
      )}
    >
      <div className="relative grid h-[166px] w-full flex-none place-items-center">
        {page.images && (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
          <img src={page.images.thumb} alt="" draggable={false} loading="lazy" className="pointer-events-none max-h-full max-w-full bg-white shadow-[0_1px_2px_rgba(15,36,26,0.12),0_4px_12px_rgba(15,36,26,0.1)]" />
        )}
        {hotspots > 0 && (
          <span title={`${hotspots} hotspot${hotspots === 1 ? "" : "s"}`} className="absolute bottom-1 right-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-accent-ink">
            {hotspots}
          </span>
        )}
        {selected && (
          <span aria-hidden="true" className="absolute left-1 top-1 grid size-[22px] place-items-center rounded-full bg-accent text-xs font-bold text-accent-ink">
            ✓
          </span>
        )}
      </div>

      <span className="text-[12.5px] font-semibold text-ink">
        {index + 1}
        {moved && (
          <small title={`Was page ${originalNumber}`} className="font-medium text-warn">
            {" "}
            (was {originalNumber})
          </small>
        )}
      </span>

      {canInsert && (
        <button
          type="button"
          title={insert_label}
          aria-label={insert_label}
          onClick={(event) => {
            event.stopPropagation();
            props.onInsert();
          }}
          className="absolute -left-[22px] top-1/2 z-2 size-[22px] -translate-y-[60%] cursor-pointer rounded-full border-0 bg-accent text-[15px] font-bold leading-none text-accent-ink opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
        >
          +
        </button>
      )}
    </div>
  );
}
