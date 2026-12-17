"use client";

import type { ViewerPage, ViewerPageMeta } from "@/types/api";
import styles from "./FlipbookViewer.module.css";
import { pageSrc } from "./PageView";

/**
 * The "Page flip" effect between two two-page spreads: drawn over the new spread for a moment.
 * Going forward, the old right page lifts at the spine and turns over to the left; its back is
 * the new left page. Until it passes the middle, the old left page still covers the left side.
 * Going back is the mirror image. Uses page images only (no hotspots) while it moves.
 */
export function PageTurn({
  from,
  to,
  dir,
  height,
  metas,
  loaded,
}: {
  from: number[];
  to: number[];
  dir: 1 | -1;
  height: number;
  metas: ViewerPageMeta[];
  loaded: Map<number, ViewerPage>;
}) {
  const img = (n: number) => {
    const meta = metas[n - 1];
    // eslint-disable-next-line @next/next/no-img-element -- page images from our API
    return <img src={pageSrc(meta, loaded.get(n), height)} alt="" draggable={false} />;
  };
  const widthOf = (n: number) => (height * metas[n - 1].width) / metas[n - 1].height;
  const wL = widthOf(to[0]);
  const wR = widthOf(to[1]);

  return (
    <div className={styles.turnLayer} aria-hidden="true">
      {dir > 0 ? (
        <>
          <div className={styles.turnUnder} style={{ left: 0, width: wL, height }}>
            {img(from[0])}
          </div>
          <div className={`${styles.leaf} ${styles.leafNext}`} style={{ left: wL, width: wR, height }}>
            <div className={styles.leafFront}>{img(from[1])}</div>
            <div className={styles.leafBack}>{img(to[0])}</div>
          </div>
        </>
      ) : (
        <>
          <div className={styles.turnUnder} style={{ left: wL, width: wR, height }}>
            {img(from[1])}
          </div>
          <div className={`${styles.leaf} ${styles.leafPrev}`} style={{ left: 0, width: wL, height }}>
            <div className={styles.leafFront}>{img(from[0])}</div>
            <div className={styles.leafBack}>{img(to[1])}</div>
          </div>
        </>
      )}
    </div>
  );
}
