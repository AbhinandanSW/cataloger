"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/common/cn";

type ImageLightboxProps = { images: { url: string; alt: string }[]; start: number; onClose: () => void };

const ROUND_BUTTON_CLASS = "absolute cursor-pointer rounded-full border-0 bg-white/14 text-white hover:bg-white/26";

/** Full-screen image viewer for image and slideshow hotspots, with previous / next and arrow keys. */
export function ImageLightbox({ images, start, onClose }: ImageLightboxProps) {
  const [index, set_index] = useState(Math.min(start, images.length - 1));
  const count = images.length;
  const step = (by: number) => set_index((current) => (current + by + count) % count);

  useEffect(() => {
    const on_key = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") set_index((current) => (current + 1) % count);
      if (event.key === "ArrowLeft") set_index((current) => (current - 1 + count) % count);
    };
    window.addEventListener("keydown", on_key);
    return () => window.removeEventListener("keydown", on_key);
  }, [count]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="fixed inset-0 z-60 grid place-items-center bg-[rgba(8,14,11,0.88)] px-2 py-14 min-[761px]:px-[72px] min-[761px]:py-12"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- media library image */}
      <img src={images[index].url} alt={images[index].alt} className="max-h-[calc(100vh-96px)] max-w-full object-contain shadow-[0_20px_60px_rgba(0,0,0,0.5)]" />
      <button type="button" onClick={onClose} aria-label="Close" className={cn(ROUND_BUTTON_CLASS, "right-4 top-4 size-10 text-2xl")}>
        ×
      </button>

      {count > 1 && (
        <>
          <button type="button" onClick={() => step(-1)} aria-label="Previous image" className={cn(ROUND_BUTTON_CLASS, "left-4 top-1/2 -mt-6 size-12 text-[30px]")}>
            <ChevronLeft size={24} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next image" className={cn(ROUND_BUTTON_CLASS, "right-4 top-1/2 -mt-6 size-12 text-[30px]")}>
            <ChevronRight size={24} aria-hidden="true" />
          </button>
          <span className="absolute bottom-[18px] text-sm text-[#e6e6e6]">
            {index + 1} / {count}
          </span>
        </>
      )}
    </div>
  );
}
