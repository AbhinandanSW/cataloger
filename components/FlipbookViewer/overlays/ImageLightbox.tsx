"use client";

import { useEffect, useState } from "react";
import styles from "../FlipbookViewer.module.css";

/**
 * Full-screen image viewer for image and slideshow hotspots.
 */

/** Full-screen image viewer with previous / next (arrow keys too). */
export function ImageLightbox({
  images,
  start,
  onClose,
}: {
  images: { url: string; alt: string }[];
  start: number;
  onClose: () => void;
}) {
  const [i, setI] = useState(Math.min(start, images.length - 1));
  const many = images.length > 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((n) => (n + 1) % images.length);
      if (e.key === "ArrowLeft")
        setI((n) => (n - 1 + images.length) % images.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [images.length]);
  return (
    <div
      className={styles.imageBox}
      role="dialog"
      aria-modal="true"
      aria-label="Image"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- media library image */}
      <img src={images[i].url} alt={images[i].alt} />
      <button
        type="button"
        className={styles.imageClose}
        onClick={onClose}
        aria-label="Close"
      >
        ×
      </button>
      {many && (
        <>
          <button
            type="button"
            className={`${styles.imageNav} ${styles.imagePrev}`}
            onClick={() => setI((i - 1 + images.length) % images.length)}
            aria-label="Previous image"
          >
            ‹
          </button>
          <button
            type="button"
            className={`${styles.imageNav} ${styles.imageNext}`}
            onClick={() => setI((i + 1) % images.length)}
            aria-label="Next image"
          >
            ›
          </button>
          <span className={styles.imageCount}>
            {i + 1} / {images.length}
          </span>
        </>
      )}
    </div>
  );
}
