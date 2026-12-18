"use client";

import { cn } from "@/common/cn";
import { video_embed_url } from "@/common/hotspots";
import type { Hotspot as HotspotData } from "@/types/overlay";
import { Slideshow } from "./slideshow";
import type { Assets } from "./types";

type RectShape = Extract<HotspotData["shape"], { kind: "rect" }>;

/** An uploaded MP4 from the media library as a playable source. */
export function uploaded_video(assets: Assets, asset_id: string | undefined): { kind: "video"; src: string } | null {
  const asset = asset_id ? assets[asset_id] : undefined;
  return asset?.kind === "video" ? { kind: "video", src: asset.url } : null;
}

/** The symbol inside the pulsing dot. */
function marker_glyph(hotspot: HotspotData) {
  switch (hotspot.action.type) {
    case "video":
      return "▶";
    case "link":
    case "external":
      return "↗";
    case "page":
      return "→";
    default:
      return "+";
  }
}

function default_label(hotspot: HotspotData) {
  switch (hotspot.action.type) {
    case "product":
      return "View product";
    case "video":
      return "Play video";
    case "page":
      return `Go to page ${hotspot.action.page}`;
    case "link":
      return "Open link";
    default:
      return "Open";
  }
}

const INLINE_MEDIA_CLASS = "size-full border-0 bg-black";

type HotspotProps = {
  hotspot: HotspotData;
  assets: Assets;
  /** This hotspot's video is playing inside the page. */
  playing: boolean;
  onPlayInline: () => void;
  onAction: () => void;
  onSlide: (index: number) => void;
  /** Product hotspots with quick add: the small "Add to cart" button. */
  onQuickAdd?: () => void;
  qty: number;
  onSetQty?: (qty: number) => void;
};

/** One clickable area on a page, with whatever it draws: a dot, a tag, an image, a slideshow or a video. */
export function Hotspot({ hotspot, assets, playing, onPlayInline, onAction, onSlide, onQuickAdd, qty, onSetQty }: HotspotProps) {
  const { action } = hotspot;
  const shape = hotspot.shape as RectShape;
  const icon = hotspot.style?.icon ?? "pulse";
  const label = hotspot.label ?? default_label(hotspot);

  const inline_video = playing && action.type === "video" ? (action.source === "upload" ? uploaded_video(assets, action.assetId) : video_embed_url(action.url ?? "", true)) : null;
  // Images and slideshows drawn on the page; the button stays on top for clicks.
  const embedded_image = action.type === "image" && action.display !== "click" ? assets[action.assetId] : undefined;
  const slides = action.type === "slideshow" ? action.assetIds.flatMap((id) => (assets[id]?.kind === "image" ? [assets[id].url] : [])) : [];
  const over_media = Boolean(embedded_image || slides.length);
  const clickable = !(action.type === "image" && action.display === "embed");

  const handle_click = () => (action.type === "video" && action.display === "inline" ? onPlayInline() : onAction());

  return (
    <div
      className="group/hotspot absolute"
      style={{ left: `${shape.x * 100}%`, top: `${shape.y * 100}%`, width: `${shape.w * 100}%`, height: `${shape.h * 100}%`, zIndex: 1 + hotspot.zIndex }}
    >
      {inline_video ? (
        inline_video.kind === "iframe" ? (
          <iframe src={inline_video.src} title={label} allow="autoplay; fullscreen" allowFullScreen className={INLINE_MEDIA_CLASS} />
        ) : (
          <video src={inline_video.src} autoPlay muted controls playsInline className={INLINE_MEDIA_CLASS} />
        )
      ) : (
        <>
          {embedded_image && (
            // eslint-disable-next-line @next/next/no-img-element -- media library image
            <img
              src={embedded_image.url}
              alt={action.type === "image" ? action.alt : ""}
              draggable={false}
              className="pointer-events-none absolute inset-0 size-full object-cover"
            />
          )}
          {action.type === "slideshow" && slides.length > 0 && <Slideshow urls={slides} intervalMs={action.intervalMs} label={label} onSlide={onSlide} />}

          {clickable && (
            <button
              type="button"
              aria-label={label}
              title={label}
              onClick={handle_click}
              className={cn(
                "absolute inset-0 cursor-pointer rounded-[4px] border-2 border-transparent bg-transparent p-0",
                "hover:border-[color-mix(in_srgb,var(--color-reader-accent)_85%,transparent)] focus-visible:border-[color-mix(in_srgb,var(--color-reader-accent)_85%,transparent)]",
                !over_media && (icon === "hidden" ? "hover:bg-[color-mix(in_srgb,var(--color-reader-accent)_16%,transparent)]" : "hover:bg-[color-mix(in_srgb,var(--color-reader-accent)_10%,transparent)] focus-visible:bg-[color-mix(in_srgb,var(--color-reader-accent)_10%,transparent)]"),
              )}
            >
              {icon === "pulse" && !over_media && (
                <span className="absolute left-1/2 top-1/2 -ml-3 -mt-3 grid size-6 place-items-center rounded-full bg-reader-accent text-xs font-bold text-white shadow-[0_2px_6px_rgba(0,0,0,0.3)] motion-safe:after:absolute motion-safe:after:-inset-1.5 motion-safe:after:animate-hotspot-pulse motion-safe:after:rounded-full motion-safe:after:border-2 motion-safe:after:border-[color-mix(in_srgb,var(--color-reader-accent)_70%,transparent)] motion-safe:after:content-['']">
                  {marker_glyph(hotspot)}
                </span>
              )}
              {icon === "tag" && (
                <span className="absolute bottom-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-[4px] bg-white px-2 py-[3px] text-[11px] font-semibold text-reader-ink shadow-[0_2px_6px_rgba(0,0,0,0.3)]">
                  {label}
                </span>
              )}
            </button>
          )}

          {onQuickAdd && action.type === "product" && action.quickAdd && <QuickAdd label={label} qty={qty} onAdd={onQuickAdd} onSetQty={onSetQty} />}
        </>
      )}
    </div>
  );
}

const QUICK_CLASS = "absolute bottom-1 right-1 z-[2] rounded-full bg-reader-button text-white shadow-[0_4px_12px_rgba(0,0,0,0.2)]";

/** "+ Add to cart" on a product hotspot, or − qty + once it is in the cart. */
function QuickAdd({ label, qty, onAdd, onSetQty }: { label: string; qty: number; onAdd: () => void; onSetQty?: (qty: number) => void }) {
  if (qty > 0 && onSetQty) {
    const step_class = "h-[26px] w-7 cursor-pointer border-0 bg-transparent text-[15px] text-white hover:bg-white/15";
    return (
      <span role="group" aria-label={`${label} in cart`} onClick={(event) => event.stopPropagation()} className={cn(QUICK_CLASS, "inline-flex items-center overflow-hidden")}>
        <button type="button" onClick={() => onSetQty(qty - 1)} aria-label={qty === 1 ? "Remove from cart" : "One less"} className={step_class}>
          −
        </button>
        <span className="min-w-[18px] text-center text-xs font-semibold">{qty}</span>
        <button type="button" onClick={onAdd} aria-label="One more" className={step_class}>
          +
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-label={`Add ${label} to cart`}
      onClick={(event) => {
        event.stopPropagation();
        onAdd();
      }}
      className={cn(QUICK_CLASS, "cursor-pointer whitespace-nowrap border-0 px-2.5 py-[5px] text-xs font-semibold hover:brightness-108")}
    >
      + Add to cart
    </button>
  );
}
