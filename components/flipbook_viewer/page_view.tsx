"use client";

import { useState } from "react";
import { cn } from "@/common/cn";
import type { ViewerPage, ViewerPageMeta } from "@/types/api";
import type { Hotspot as HotspotData } from "@/types/overlay";
import { Hotspot } from "./hotspot";
import type { Assets } from "./types";

/** The page image for this height: the sharp size once the page is loaded, else the thumbnail. */
export function pageSrc(meta: ViewerPageMeta, page: ViewerPage | undefined, height: number) {
  if (!page) return meta.thumb;
  return height > 1100 ? page.images.xl : height > 700 ? page.images.lg : page.images.md;
}

type PageViewProps = {
  meta: ViewerPageMeta;
  /** Undefined while its chunk loads: the thumbnail stands in, without hotspots. */
  page: ViewerPage | undefined;
  failed: boolean;
  height: number;
  assets: Assets;
  onSlide: (hotspot_id: string, index: number) => void;
  onAction: (hotspot: HotspotData) => void;
  onQuickAdd?: (hotspot: HotspotData) => void;
  qtyOf: (sku: string) => number;
  onSetQty?: (sku: string, qty: number) => void;
};

/** One page on the stage: its image and its hotspots. */
export function PageView({ meta, page, failed, height, assets, onSlide, onAction, onQuickAdd, qtyOf, onSetQty }: PageViewProps) {
  const [playing_id, set_playing_id] = useState<string | null>(null);
  const width = (height * meta.width) / meta.height;
  const hotspots = (page?.overlays.items ?? []).filter((hotspot) => hotspot.shape.kind === "rect").sort((a, b) => a.zIndex - b.zIndex);

  return (
    <div className="relative bg-white [&+&]:shadow-[inset_10px_0_14px_-12px_rgba(15,36,26,0.35)]" style={{ width, height }}>
      {/* The thumbnail is already cached from the manifest, so something shows at once; the sharp image replaces it. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- page images are pre-sized WebP from our API */}
      <img src={pageSrc(meta, page, height)} alt={`Page ${meta.pageNumber}`} draggable={false} className={cn("absolute inset-0 size-full select-none", !page && "blur-[2px]")} />

      {!page && failed && (
        <span className="absolute left-1/2 top-1/2 -translate-1/2 rounded-md bg-[rgba(15,36,26,0.85)] px-3 py-2 text-center text-sm text-white">
          Could not load this page. Check your connection.
        </span>
      )}

      {hotspots.map((hotspot) => {
        const sku = hotspot.action.type === "product" ? hotspot.action.skus[0] : undefined;
        return (
          <Hotspot
            key={hotspot.id}
            hotspot={hotspot}
            assets={assets}
            playing={playing_id === hotspot.id}
            onPlayInline={() => set_playing_id(hotspot.id)}
            onAction={() => onAction(hotspot)}
            onSlide={(index) => onSlide(hotspot.id, index)}
            onQuickAdd={onQuickAdd && (() => onQuickAdd(hotspot))}
            qty={sku ? qtyOf(sku) : 0}
            onSetQty={onSetQty && sku ? (qty) => onSetQty(sku, qty) : undefined}
          />
        );
      })}
    </div>
  );
}
