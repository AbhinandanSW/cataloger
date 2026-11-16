"use client";

import { useParams } from "next/navigation";
import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useAssets } from "@/hooks/useAssets";
import { useEditorStore } from "@/hooks/useEditorStore";
import type { Hotspot, RectShape } from "@/types/overlay";
import { clamp01, normalizeRect, rectFromPoints } from "@/utils/geometry";
import { ACTION_LABELS, hotspotIssue } from "@/utils/hotspots";
import styles from "../page.module.css";

/**
 * One page in the editor: draw a new hotspot, select, move and resize existing ones.
 */

type Gesture =
  | { kind: "draw"; startX: number; startY: number }
  | {
      kind: "move";
      id: string;
      startX: number;
      startY: number;
      orig: RectShape;
    }
  | {
      kind: "resize";
      id: string;
      corner: "tl" | "tr" | "bl" | "br";
      orig: RectShape;
    };

export function PageCanvas({
  pageNumber,
  width,
  height,
}: {
  pageNumber: number;
  width: number;
  height: number;
}) {
  const page = useEditorStore((s) => s.pages[pageNumber - 1]);
  const overlays = useEditorStore((s) => s.overlays[pageNumber]);
  const selected = useEditorStore((s) => s.selected);
  const tool = useEditorStore((s) => s.tool);
  const pageCount = useEditorStore((s) => s.pages.length);
  const ref = useRef<HTMLDivElement>(null);
  // Thumbnails for image and slideshow hotspots shown on the page (one shared query).
  const { workspace: ws } = useParams<{ workspace: string }>();
  const images = useAssets(ws, { kind: "image" });
  const thumbOf = (h: Hotspot): string | null => {
    const id =
      h.action.type === "image" && h.action.display !== "click"
        ? h.action.assetId
        : h.action.type === "slideshow"
          ? h.action.assetIds[0]
          : null;
    return (id && images.data?.find((x) => x.id === id)?.thumbUrl) || null;
  };
  const gesture = useRef<Gesture | null>(null);
  const [preview, setPreviewState] = useState<{
    id: string | null;
    shape: RectShape;
  } | null>(null);
  // Mirrors preview synchronously so pointer-up never reads a stale render (fast clicks/drags).
  const previewRef = useRef<{ id: string | null; shape: RectShape } | null>(
    null,
  );
  const setPreview = (v: { id: string | null; shape: RectShape } | null) => {
    previewRef.current = v;
    setPreviewState(v);
  };

  const point = (e: ReactPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return {
      x: clamp01((e.clientX - r.left) / r.width),
      y: clamp01((e.clientY - r.top) / r.height),
    };
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const p = point(e);
    const target = e.target as HTMLElement;
    const hotspotEl = target.closest<HTMLElement>("[data-hotspot]");
    const handle = target.dataset.handle as
      "tl" | "tr" | "bl" | "br" | undefined;
    const s = useEditorStore.getState();

    if (tool !== "select") {
      gesture.current = { kind: "draw", startX: p.x, startY: p.y };
      setPreview({
        id: null,
        shape: { kind: "rect", x: p.x, y: p.y, w: 0, h: 0 },
      });
    } else if (hotspotEl) {
      const id = hotspotEl.dataset.hotspot!;
      const h = overlays?.items.find((i) => i.id === id);
      if (!h || h.shape.kind !== "rect") return;
      s.select({ page: pageNumber, id });
      gesture.current = handle
        ? { kind: "resize", id, corner: handle, orig: h.shape }
        : { kind: "move", id, startX: p.x, startY: p.y, orig: h.shape };
    } else {
      s.select(null);
      return;
    }
    ref.current!.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const p = point(e);
    if (g.kind === "draw") {
      setPreview({
        id: null,
        shape: rectFromPoints(g.startX, g.startY, p.x, p.y),
      });
    } else if (g.kind === "move") {
      setPreview({
        id: g.id,
        shape: normalizeRect({
          ...g.orig,
          x: g.orig.x + p.x - g.startX,
          y: g.orig.y + p.y - g.startY,
        }),
      });
    } else {
      const { x, y, w, h } = g.orig;
      const left = g.corner === "tl" || g.corner === "bl" ? p.x : x;
      const right = g.corner === "tr" || g.corner === "br" ? p.x : x + w;
      const top = g.corner === "tl" || g.corner === "tr" ? p.y : y;
      const bottom = g.corner === "bl" || g.corner === "br" ? p.y : y + h;
      setPreview({ id: g.id, shape: rectFromPoints(left, top, right, bottom) });
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    const s = useEditorStore.getState();
    const preview = previewRef.current;
    if (g && preview) {
      if (g.kind === "draw" && tool !== "select") {
        // A click without dragging places a default-sized box.
        const shape =
          preview.shape.w < 0.02 || preview.shape.h < 0.02
            ? normalizeRect({
                kind: "rect",
                x: g.startX - 0.1,
                y: g.startY - 0.05,
                w: 0.2,
                h: 0.1,
              })
            : preview.shape;
        s.addHotspot(pageNumber, shape, tool);
      } else if (g.kind !== "draw") {
        const o = g.orig;
        const n = preview.shape;
        if (o.x !== n.x || o.y !== n.y || o.w !== n.w || o.h !== n.h)
          s.updateHotspot(pageNumber, g.id, { shape: n });
      }
    }
    setPreview(null);
  };

  if (!page) return null;
  const items = overlays?.items ?? [];

  return (
    <div
      ref={ref}
      className={styles.page}
      style={{ width, height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        gesture.current = null;
        setPreview(null);
      }}
    >
      {page.images && (
        // eslint-disable-next-line @next/next/no-img-element -- page images come from our own API
        <img
          src={height > 900 ? page.images.xl : page.images.lg}
          alt={`Page ${pageNumber}`}
          draggable={false}
        />
      )}
      <span className={styles.pageNo}>{pageNumber}</span>
      {[...items]
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((h) => {
          const shape = preview?.id === h.id ? preview.shape : h.shape;
          if (shape.kind !== "rect") return null;
          const isSel = selected?.page === pageNumber && selected.id === h.id;
          const issue = hotspotIssue(h, pageCount);
          return (
            <div
              key={h.id}
              data-hotspot={h.id}
              className={`${styles.hs} ${styles[`hs_${h.action.type}`] ?? ""} ${isSel ? styles.hsSel : ""} ${issue ? styles.hsBad : ""}`}
              style={{
                left: `${shape.x * 100}%`,
                top: `${shape.y * 100}%`,
                width: `${shape.w * 100}%`,
                height: `${shape.h * 100}%`,
                pointerEvents: tool === "select" ? "auto" : "none",
              }}
              title={issue ?? h.label ?? ACTION_LABELS[h.action.type]}
            >
              {thumbOf(h) && (
                // eslint-disable-next-line @next/next/no-img-element -- media library thumbnail
                <img
                  className={styles.hsMedia}
                  src={thumbOf(h)!}
                  alt=""
                  draggable={false}
                />
              )}
              <span className={styles.hsLabel}>
                {issue ? "! " : ""}
                {h.label || ACTION_LABELS[h.action.type]}
              </span>
              {isSel &&
                (["tl", "tr", "bl", "br"] as const).map((c) => (
                  <i
                    key={c}
                    data-handle={c}
                    className={`${styles.handle} ${styles[c]}`}
                  />
                ))}
            </div>
          );
        })}
      {preview && preview.id === null && (
        <div
          className={`${styles.hs} ${styles.hsDraft}`}
          style={{
            left: `${preview.shape.x * 100}%`,
            top: `${preview.shape.y * 100}%`,
            width: `${preview.shape.w * 100}%`,
            height: `${preview.shape.h * 100}%`,
          }}
        />
      )}
    </div>
  );
}
