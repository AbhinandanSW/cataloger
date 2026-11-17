"use client";

import { useEffect, useState } from "react";
import type { ViewerPage, ViewerPageMeta } from "@/types/api";
import type { Hotspot } from "@/types/overlay";
import { videoEmbedUrl } from "@/utils/hotspots";
import styles from "./FlipbookViewer.module.css";
import type { Assets } from "./types";

/**
 * One page on the stage: the page image, its hotspots (links, products, video, slideshow…) and quick add-to-cart buttons.
 */

/** The page image to show at this height: the sharp size once the page is loaded, else the thumbnail. */
export function pageSrc(meta: ViewerPageMeta, page: ViewerPage | undefined, height: number) {
  if (!page) return meta.thumb;
  return height > 1100 ? page.images.xl : height > 700 ? page.images.lg : page.images.md;
}

export function PageView({
  meta,
  page,
  failed,
  height,
  assets,
  onSlide,
  onAction,
  onQuickAdd,
  qtyOf,
  onSetQty,
}: {
  meta: ViewerPageMeta;
  /** Undefined while its chunk is loading: the thumbnail stands in, without hotspots. */
  page: ViewerPage | undefined;
  failed: boolean;
  height: number;
  assets: Assets;
  onSlide: (hotspotId: string, index: number) => void;
  onAction: (
    h: Hotspot,
  ) => void; /** Product hotspots with quickAdd: the small "Add to cart" button. */
  onQuickAdd?: (h: Hotspot) => void;
  qtyOf?: (sku: string) => number;
  onSetQty?: (sku: string, qty: number) => void;
}) {
  const width = (height * meta.width) / meta.height;
  const [inlineVideo, setInlineVideo] = useState<string | null>(null);
  const src = pageSrc(meta, page, height);

  return (
    <div className={styles.page} style={{ width, height }}>
      {/* The thumbnail is already cached (manifest), so something shows at once; the sharp image replaces it. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- page images are pre-sized WebP from our API */}
      <img
        src={src}
        alt={`Page ${meta.pageNumber}`}
        draggable={false}
        className={page ? undefined : styles.pageLoading}
      />
      {!page && failed && (
        <span className={styles.pageError}>
          Could not load this page. Check your connection.
        </span>
      )}
      {(page?.overlays.items ?? [])
        .filter((h) => h.shape.kind === "rect")
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((h) => {
          const s = h.shape as Extract<Hotspot["shape"], { kind: "rect" }>;
          const icon = h.style?.icon ?? "pulse";
          const label = h.label ?? defaultLabel(h);
          const isInlineVideo =
            h.action.type === "video" &&
            h.action.display === "inline" &&
            inlineVideo === h.id;
          const embed =
            isInlineVideo && h.action.type === "video"
              ? h.action.source === "upload"
                ? uploadedVideo(assets, h.action.assetId)
                : videoEmbedUrl(h.action.url ?? "", true)
              : null;
          // Images and slideshows drawn on the page (the button stays on top for clicks).
          const embeddedImage =
            h.action.type === "image" && h.action.display !== "click"
              ? assets[h.action.assetId]
              : undefined;
          const slides =
            h.action.type === "slideshow"
              ? h.action.assetIds.flatMap((id) =>
                  assets[id]?.kind === "image" ? [assets[id].url] : [],
                )
              : [];
          const clickable = !(
            h.action.type === "image" && h.action.display === "embed"
          );
          return (
            <div
              key={h.id}
              className={`${styles.hs} ${icon === "hidden" ? styles.hsHidden : ""}`}
              style={{
                left: `${s.x * 100}%`,
                top: `${s.y * 100}%`,
                width: `${s.w * 100}%`,
                height: `${s.h * 100}%`,
                zIndex: 1 + h.zIndex,
              }}
            >
              {embed ? (
                embed.kind === "iframe" ? (
                  <iframe
                    src={embed.src}
                    title={label}
                    allow="autoplay; fullscreen"
                    allowFullScreen
                    className={styles.inlineMedia}
                  />
                ) : (
                  <video
                    src={embed.src}
                    autoPlay
                    muted
                    controls
                    playsInline
                    className={styles.inlineMedia}
                  />
                )
              ) : (
                <>
                  {embeddedImage && (
                    // eslint-disable-next-line @next/next/no-img-element -- media library image
                    <img
                      className={styles.inlineMedia}
                      src={embeddedImage.url}
                      alt={h.action.type === "image" ? h.action.alt : ""}
                      draggable={false}
                    />
                  )}
                  {slides.length > 0 && h.action.type === "slideshow" && (
                    <Slideshow
                      urls={slides}
                      intervalMs={h.action.intervalMs}
                      label={label}
                      onSlide={(i) => onSlide(h.id, i)}
                    />
                  )}
                  {clickable && (
                    <button
                      type="button"
                      className={`${styles.hsBtn} ${embeddedImage || slides.length ? styles.hsOverMedia : ""}`}
                      aria-label={label}
                      title={label}
                      onClick={() => {
                        if (
                          h.action.type === "video" &&
                          h.action.display === "inline"
                        )
                          setInlineVideo(h.id);
                        else onAction(h);
                      }}
                    >
                      {icon === "pulse" && !slides.length && !embeddedImage && (
                        <span className={styles.dot}>{markerGlyph(h)}</span>
                      )}
                      {icon === "tag" && (
                        <span className={styles.tag}>{label}</span>
                      )}
                    </button>
                  )}{" "}
                  {onQuickAdd &&
                    h.action.type === "product" &&
                    h.action.quickAdd &&
                    (() => {
                      const sku = h.action.skus[0];
                      const qty = qtyOf?.(sku) ?? 0;
                      return qty > 0 && onSetQty ? (
                        <span
                          className={styles.quickStepper}
                          role="group"
                          aria-label={`${label} in cart`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onSetQty(sku, qty - 1)}
                            aria-label={
                              qty === 1 ? "Remove from cart" : "One less"
                            }
                          >
                            −
                          </button>
                          <span>{qty}</span>
                          <button
                            type="button"
                            onClick={() => onQuickAdd(h)}
                            aria-label="One more"
                          >
                            +
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={styles.quickAdd}
                          aria-label={`Add ${label} to cart`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickAdd(h);
                          }}
                        >
                          + Add to cart
                        </button>
                      );
                    })()}
                </>
              )}
            </div>
          );
        })}
    </div>
  );
}

/** An uploaded MP4 from the media library as a playable source. */
export function uploadedVideo(
  assets: Assets,
  assetId: string | undefined,
): { kind: "video"; src: string } | null {
  const asset = assetId ? assets[assetId] : undefined;
  return asset?.kind === "video" ? { kind: "video", src: asset.url } : null;
}

/** Cross-fading images inside a hotspot; pauses on hover, honours reduced motion. */
function Slideshow({
  urls,
  intervalMs,
  label,
  onSlide,
}: {
  urls: string[];
  intervalMs: number;
  label: string;
  onSlide: (i: number) => void;
}) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (
      urls.length < 2 ||
      paused ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const t = setInterval(() => setI((n) => (n + 1) % urls.length), intervalMs);
    return () => clearInterval(t);
  }, [urls.length, intervalMs, paused]);
  useEffect(() => {
    onSlide(i);
  }, [i, onSlide]);
  return (
    <div
      className={styles.slideshow}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      aria-label={label}
      role="img"
    >
      {urls.map((u, n) => (
        // eslint-disable-next-line @next/next/no-img-element -- media library image
        <img
          key={u + n}
          src={u}
          alt=""
          className={n === i ? styles.slideOn : undefined}
          draggable={false}
          loading={n === 0 ? "eager" : "lazy"}
        />
      ))}
      {urls.length > 1 && (
        <span className={styles.slideDots} aria-hidden="true">
          {urls.map((_, n) => (
            <i key={n} className={n === i ? styles.dotOn : undefined} />
          ))}
        </span>
      )}
    </div>
  );
}

const markerGlyph = (h: Hotspot) =>
  h.action.type === "video"
    ? "▶"
    : h.action.type === "link" || h.action.type === "external"
      ? "↗"
      : h.action.type === "page"
        ? "→"
        : "+";

function defaultLabel(h: Hotspot) {
  switch (h.action.type) {
    case "product":
      return "View product";
    case "video":
      return "Play video";
    case "page":
      return `Go to page ${h.action.page}`;
    case "link":
      return "Open link";
    default:
      return "Open";
  }
}
