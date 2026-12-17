"use client";

import { useEffect, useState } from "react";
import { cn } from "@/common/cn";

type SlideshowProps = { urls: string[]; intervalMs: number; label: string; onSlide: (index: number) => void };

/** Images cross-fading inside a hotspot. Pauses on hover and respects reduced motion. */
export function Slideshow({ urls, intervalMs, label, onSlide }: SlideshowProps) {
  const [index, set_index] = useState(0);
  const [paused, set_paused] = useState(false);

  useEffect(() => {
    const reduced_motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (urls.length < 2 || paused || reduced_motion) return;
    const timer = setInterval(() => set_index((current) => (current + 1) % urls.length), intervalMs);
    return () => clearInterval(timer);
  }, [urls.length, intervalMs, paused]);

  useEffect(() => onSlide(index), [index, onSlide]);

  return (
    <div role="img" aria-label={label} onPointerEnter={() => set_paused(true)} onPointerLeave={() => set_paused(false)} className="absolute inset-0 overflow-hidden">
      {urls.map((url, n) => (
        // eslint-disable-next-line @next/next/no-img-element -- media library image
        <img
          key={url + n}
          src={url}
          alt=""
          draggable={false}
          loading={n === 0 ? "eager" : "lazy"}
          className={cn("absolute inset-0 size-full object-cover transition-opacity duration-600", n === index ? "opacity-100" : "opacity-0")}
        />
      ))}

      {urls.length > 1 && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-1.5 flex justify-center gap-[5px]">
          {urls.map((_, n) => (
            <i key={n} className={cn("size-1.5 rounded-full shadow-[0_0_2px_rgba(0,0,0,0.4)]", n === index ? "bg-white" : "bg-white/55")} />
          ))}
        </span>
      )}
    </div>
  );
}
