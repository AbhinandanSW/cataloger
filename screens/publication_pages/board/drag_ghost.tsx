/** Follows the pointer while dragging: the grabbed page, with a count when several move. */
export function DragGhost({ x, y, thumb, count }: { x: number; y: number; thumb?: string; count: number }) {
  return (
    <div
      aria-hidden="true"
      style={{ left: x, top: y }}
      className="pointer-events-none fixed z-50 w-[70px] -translate-x-1/2 -translate-y-[60%] -rotate-3 bg-white shadow-[6px_6px_0_-1px_#fff,6px_6px_0_0_var(--color-line-strong),0_12px_28px_rgba(15,36,26,0.3)]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API */}
      {thumb && <img src={thumb} alt="" className="block w-full" />}
      {count > 1 && <b className="absolute -right-2.5 -top-2.5 grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs text-accent-ink">{count}</b>}
    </div>
  );
}
