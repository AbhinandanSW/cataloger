import type { Overlay } from "../types";

type MediaOverlay = Extract<NonNullable<Overlay>, { kind: "video" | "external" }>;

/** A video, or an external page in a frame, over the reader. */
export function MediaLightbox({ overlay, onClose }: { overlay: MediaOverlay; onClose: () => void }) {
  const external = overlay.kind === "external" ? overlay : null;
  const frame_class = "size-full border-0 bg-white";

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="fixed inset-0 z-20 grid place-items-center bg-[rgba(15,36,26,0.6)] p-6 backdrop-blur-[3px]"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-md bg-black" style={{ maxWidth: external?.maxWidth ?? 960, maxHeight: external?.maxHeight }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-2 top-2 z-[1] size-[34px] cursor-pointer rounded-full border-0 bg-black/60 text-xl text-white"
        >
          ×
        </button>

        {overlay.kind === "external" ? (
          <iframe src={overlay.url} title="External content" sandbox="allow-scripts allow-forms allow-same-origin allow-popups" className={frame_class} />
        ) : overlay.src.kind === "iframe" ? (
          <iframe src={overlay.src.src} title="Video" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen className={frame_class} />
        ) : (
          <video src={overlay.src.src} controls autoPlay playsInline className="size-full border-0 bg-black" />
        )}
      </div>
    </div>
  );
}
