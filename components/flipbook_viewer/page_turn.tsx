import { cn } from "@/common/cn";
import type { ViewerPage, ViewerPageMeta } from "@/types/api";
import { page_src } from "./page_view";

type PageTurnProps = {
  from: number[];
  to: number[];
  dir: 1 | -1;
  height: number;
  metas: ViewerPageMeta[];
  loaded: Map<number, ViewerPage>;
};

const FACE_CLASS = "absolute inset-0 bg-white backface-hidden after:pointer-events-none after:absolute after:inset-0 after:content-['']";
/** Shade toward the spine, as on a page that is lifting. */
const SHADE_LEFT = "after:bg-[linear-gradient(to_right,rgba(0,0,0,0.22),rgba(0,0,0,0)_30%)]";
const SHADE_RIGHT = "after:bg-[linear-gradient(to_left,rgba(0,0,0,0.22),rgba(0,0,0,0)_30%)]";

/**
 * The "Page flip" effect between two two-page spreads, drawn over the new spread for a moment.
 * Going forward, the old right page lifts at the spine and turns over to the left; its back is
 * the new left page. Until it passes the middle, the old left page still covers the left side.
 * Going back is the mirror image. Only page images are drawn while it moves.
 */
export function PageTurn({ from, to, dir, height, metas, loaded }: PageTurnProps) {
  const image = (page_number: number) => (
    // eslint-disable-next-line @next/next/no-img-element -- page images from our API
    <img src={page_src(metas[page_number - 1], loaded.get(page_number), height)} alt="" draggable={false} className="block size-full object-fill" />
  );
  const width_of = (page_number: number) => (height * metas[page_number - 1].width) / metas[page_number - 1].height;
  const left_width = width_of(to[0]);
  const right_width = width_of(to[1]);
  const forward = dir > 0;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[4]">
      <div
        className="absolute top-0 motion-safe:animate-turn-under"
        style={forward ? { left: 0, width: left_width, height } : { left: left_width, width: right_width, height }}
      >
        {image(forward ? from[0] : from[1])}
      </div>

      <div
        className={cn("absolute top-0 transform-3d", forward ? "origin-left motion-safe:animate-leaf-next" : "origin-right motion-safe:animate-leaf-prev")}
        style={forward ? { left: left_width, width: right_width, height } : { left: 0, width: left_width, height }}
      >
        <div className={cn(FACE_CLASS, forward ? SHADE_LEFT : SHADE_RIGHT)}>{image(forward ? from[1] : from[0])}</div>
        <div className={cn(FACE_CLASS, "rotate-y-180", forward ? SHADE_RIGHT : SHADE_LEFT)}>{image(forward ? to[0] : to[1])}</div>
      </div>
    </div>
  );
}
