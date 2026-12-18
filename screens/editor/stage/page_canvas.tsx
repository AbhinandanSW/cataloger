"use client";

import { useParams } from "next/navigation";
import { useRef } from "react";
import { cn } from "@/common/cn";
import { ACTION_LABELS, hotspot_issue } from "@/common/hotspots";
import { useAssets } from "@/hooks/queries/use_assets";
import { useEditorStore } from "@/stores/use_editor_store";
import type { Hotspot } from "@/types/overlay";
import { HOTSPOT_COLORS, ISSUE_COLOR } from "../hotspot_types";
import { HotspotBox } from "./hotspot_box";
import { useHotspotGestures } from "./use_hotspot_gestures";

/** Page images above this height use the extra-large rendition. */
const XL_FROM = 900;

/** The asset shown inside an image (when on the page) or slideshow hotspot. */
function picture_of(hotspot: Hotspot) {
  const { action } = hotspot;
  if (action.type === "image" && action.display !== "click") return action.assetId;
  if (action.type === "slideshow") return action.assetIds[0];
  return null;
}

type PageCanvasProps = { pageNumber: number; width: number; height: number };

/** One page in the editor, with its hotspots to draw, select, move and resize. */
export function PageCanvas({ pageNumber, width, height }: PageCanvasProps) {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const page = useEditorStore((state) => state.pages[pageNumber - 1]);
  const overlays = useEditorStore((state) => state.overlays[pageNumber]);
  const selected = useEditorStore((state) => state.selected);
  const tool = useEditorStore((state) => state.tool);
  const page_count = useEditorStore((state) => state.pages.length);
  // One shared query gives the thumbnails for every image hotspot.
  const images = useAssets(ws, { kind: "image" });
  const element = useRef<HTMLDivElement>(null);
  const items = overlays?.items ?? [];
  const { preview, handlers } = useHotspotGestures(element, pageNumber, items);

  if (!page) return null;

  const thumb_of = (hotspot: Hotspot) => {
    const asset_id = picture_of(hotspot);
    return (asset_id && images.data?.find((asset) => asset.id === asset_id)?.thumbUrl) || null;
  };

  return (
    <div
      ref={element}
      style={{ width, height }}
      {...handlers}
      className={cn("relative touch-none bg-white not-first:shadow-[inset_10px_0_14px_-12px_rgba(0,0,0,0.35)]", tool !== "select" && "cursor-crosshair")}
    >
      {page.images && (
        // eslint-disable-next-line @next/next/no-img-element -- page images come from our own API
        <img src={height > XL_FROM ? page.images.xl : page.images.lg} alt={`Page ${pageNumber}`} draggable={false} className="pointer-events-none absolute inset-0 size-full object-fill" />
      )}
      <span className="absolute -bottom-[26px] left-1/2 -translate-x-1/2 text-2xs text-muted tabular-nums">{pageNumber}</span>

      {[...items]
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((hotspot) => {
          const shape = preview?.id === hotspot.id ? preview.shape : hotspot.shape;
          if (shape.kind !== "rect") return null;
          const issue = hotspot_issue(hotspot, page_count);
          const name = hotspot.label || ACTION_LABELS[hotspot.action.type];
          return (
            <HotspotBox
              key={hotspot.id}
              id={hotspot.id}
              shape={shape}
              color={issue ? ISSUE_COLOR : HOTSPOT_COLORS[hotspot.action.type]}
              label={issue ? `! ${name}` : name}
              title={issue ?? name}
              thumb={thumb_of(hotspot)}
              selected={selected?.page === pageNumber && selected.id === hotspot.id}
              interactive={tool === "select"}
            />
          );
        })}

      {preview?.id === null && <HotspotBox shape={preview.shape} color={HOTSPOT_COLORS.product} draft />}
    </div>
  );
}
