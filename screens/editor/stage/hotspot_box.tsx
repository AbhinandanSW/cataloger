import { cn } from "@/common/cn";
import type { RectShape } from "@/types/overlay";
import { color_var } from "../hotspot_types";

export type Corner = "tl" | "tr" | "bl" | "br";

const CORNERS: Record<Corner, string> = {
  tl: "-top-[7px] -left-[7px] cursor-nwse-resize",
  tr: "-top-[7px] -right-[7px] cursor-nesw-resize",
  bl: "-bottom-[7px] -left-[7px] cursor-nesw-resize",
  br: "-right-[7px] -bottom-[7px] cursor-nwse-resize",
};

/** Places a box by its shape, in percent of the page. */
export const shape_style = (shape: RectShape) => ({
  left: `${shape.x * 100}%`,
  top: `${shape.y * 100}%`,
  width: `${shape.w * 100}%`,
  height: `${shape.h * 100}%`,
});

type HotspotBoxProps = {
  id?: string;
  shape: RectShape;
  color: string;
  label?: string;
  title?: string;
  /** Picture shown inside, for image and slideshow hotspots. */
  thumb?: string | null;
  selected?: boolean;
  /** The box being drawn: solid, and it ignores the pointer. */
  draft?: boolean;
  interactive?: boolean;
};

/** A hotspot on the editor canvas: tinted area, label tag, and resize handles when selected. */
export function HotspotBox({ id, shape, color, label, title, thumb, selected, draft, interactive = true }: HotspotBoxProps) {
  return (
    <div
      data-hotspot={id}
      title={title}
      style={{ ...shape_style(shape), ...color_var(color), pointerEvents: interactive && !draft ? "auto" : "none" }}
      className={cn(
        "absolute cursor-move rounded-md border-[1.5px] border-dashed border-(--c) bg-[color-mix(in_srgb,var(--c)_12%,transparent)] transition-colors hover:bg-[color-mix(in_srgb,var(--c)_22%,transparent)]",
        selected && "z-2 border-2 border-solid shadow-[0_0_0_4px_color-mix(in_srgb,var(--c)_18%,transparent)]",
        draft && "border-solid",
      )}
    >
      {thumb && (
        // eslint-disable-next-line @next/next/no-img-element -- media library thumbnail
        <img src={thumb} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full object-cover opacity-90" />
      )}
      {label && (
        <span className="pointer-events-none absolute -top-[11px] left-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-(--c) px-[7px] py-px text-[10.5px] leading-normal font-semibold text-white shadow-[0_1px_3px_rgba(0,0,0,0.18)]">
          {label}
        </span>
      )}
      {selected &&
        (Object.keys(CORNERS) as Corner[]).map((corner) => (
          <i key={corner} data-handle={corner} className={cn("absolute size-[11px] rounded-full border-2 border-(--c) bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)]", CORNERS[corner])} />
        ))}
    </div>
  );
}
