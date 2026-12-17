"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/Button/Button";
import { useEditorStore } from "@/hooks/useEditorStore";
import { useHorizontalWindow } from "@/hooks/useWindowing";
import { toSpreads } from "@/utils/geometry";
import styles from "../page.module.css";

/**
 * Thumbnail strip along the bottom of the editor (windowed for long catalogs).
 */

/** Width of one strip tile plus the gap after it (see .thumb in the CSS). */
const STRIP_STRIDE = 96;
/** Thumbnail height in px (see .thumbImgs). */
const THUMB_H = 58;

export function PageStrip({ layout }: { layout: "booklet" | "single" }) {
  const pages = useEditorStore((s) => s.pages);
  const spreadIndex = useEditorStore((s) => s.spread);
  const setSpread = useEditorStore((s) => s.setSpread);
  const overlays = useEditorStore((s) => s.overlays);
  const spreads = useMemo(
    () => toSpreads(pages.length, layout),
    [pages.length, layout],
  );
  // Only the thumbnails in view are rendered (fixed-width tiles), so 1,000 pages stay smooth.
  const listRef = useRef<HTMLDivElement>(null);
  const { start, end, reveal } = useHorizontalWindow(
    listRef,
    spreads.length,
    STRIP_STRIDE,
  );

  useEffect(() => reveal(spreadIndex), [spreadIndex, reveal]);

  const label = (s: number[]) => (s.length > 1 ? `${s[0]}–${s[1]}` : `${s[0]}`);

  return (
    <div className={styles.strip}>
      <div className={styles.thumbs} ref={listRef}>
        <div
          className={styles.thumbsTrack}
          style={{
            width: spreads.length * STRIP_STRIDE,
            paddingLeft: start * STRIP_STRIDE,
          }}
        >
          {spreads.slice(start, end).map((s, j) => {
            const i = start + j;
            const count = s.reduce(
              (n, p) => n + (overlays[p]?.items.length ?? 0),
              0,
            );
            return (
              <button
                key={i}
                type="button"
                className={`${styles.thumb} ${i === spreadIndex ? styles.thumbOn : ""}`}
                onClick={() => setSpread(i)}
                aria-label={`Pages ${label(s)}${count ? `, ${count} hotspots` : ""}`}
                aria-current={i === spreadIndex}
              >
                <span className={styles.thumbImgs}>
                  {s.map((n) =>
                    pages[n - 1]?.images ? (
                      // Sized before it loads: a lazy image with no width never loads.
                      // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our own API
                      <img
                        key={n}
                        src={pages[n - 1].images!.thumb}
                        alt=""
                        loading="lazy"
                        width={Math.round((THUMB_H * pages[n - 1].width) / pages[n - 1].height)}
                        height={THUMB_H}
                        style={{ width: Math.round((THUMB_H * pages[n - 1].width) / pages[n - 1].height) }}
                      />
                    ) : null,
                  )}
                </span>
                <span className={styles.thumbLabel}>
                  {label(s)}
                  {count > 0 && <em>{count}</em>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className={styles.pager}>
        <Button
          size="sm"
          onClick={() => setSpread(Math.max(0, spreadIndex - 1))}
          disabled={spreadIndex === 0}
          aria-label="Previous pages"
        >
          <ChevronLeft size={16} strokeWidth={2} />
        </Button>
        <span>
          {spreads[spreadIndex] ? label(spreads[spreadIndex]) : ""} /{" "}
          {pages.length}
        </span>
        <Button
          size="sm"
          onClick={() =>
            setSpread(Math.min(spreads.length - 1, spreadIndex + 1))
          }
          disabled={spreadIndex >= spreads.length - 1}
          aria-label="Next pages"
        >
          <ChevronRight size={16} strokeWidth={2} />
        </Button>
      </div>
    </div>
  );
}
