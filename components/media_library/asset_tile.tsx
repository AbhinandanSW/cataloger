import { Play } from "lucide-react";
import { cn } from "@/common/cn";
import { format_bytes } from "@/common/format";
import type { AssetItem } from "@/types/api";

type AssetTileProps = {
  item: AssetItem;
  selected?: boolean;
  /** Position in a multi-pick, shown as a number badge. */
  order?: number;
  onClick?: () => void;
};

/** One image or video of the media library as a square tile. */
export function AssetTile({ item, selected, order, onClick }: AssetTileProps) {
  const size = item.width && item.height ? `${item.width}×${item.height} · ` : item.kind === "video" ? "Video · " : "";

  return (
    <button
      type="button"
      title={item.fileName}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col gap-1 rounded-md border-2 p-1.5 text-left text-xs text-ink",
        selected ? "border-accent bg-accent-soft" : "border-transparent bg-transparent hover:bg-surface-2",
      )}
    >
      <span className="relative grid aspect-square place-items-center overflow-hidden rounded-sm bg-[repeating-conic-gradient(var(--color-surface-2)_0_25%,var(--color-surface)_0_50%)] bg-[length:14px_14px]">
        {item.thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnails come from our own API
          <img src={item.thumbUrl} alt="" loading="lazy" draggable={false} className="size-full object-contain" />
        ) : (
          <span aria-hidden="true" className="grid size-full place-items-center bg-[#111111] text-[#f26b1d]">
            <Play className="size-7" />
          </span>
        )}
        {order != null && (
          <em className="absolute left-1.5 top-1.5 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-accent text-xs font-bold not-italic text-accent-ink">
            {order}
          </em>
        )}
      </span>
      <span className="truncate font-semibold">{item.fileName}</span>
      <small className="text-[11px] text-muted">
        {size}
        {format_bytes(item.size)}
      </small>
    </button>
  );
}
