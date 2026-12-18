import { useEffect, useState } from "react";

export const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/** The next zoom level up or down from the current one. */
function step_from(zoom: number, direction: 1 | -1) {
  const index = ZOOMS.findIndex((level) => level >= zoom - 0.001);
  const from = index < 0 ? ZOOMS.length - 1 : index;
  return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, from + direction))];
}

/** Canvas zoom, with + / − / 0 keys outside text fields. 1 means "fit to the window". */
export function useZoom() {
  const [zoom, set_zoom] = useState(1);
  const step = (direction: 1 | -1) => set_zoom((current) => step_from(current, direction));

  useEffect(() => {
    function handle_key(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;

      if (event.key === "+" || event.key === "=") set_zoom((current) => step_from(current, 1));
      else if (event.key === "-") set_zoom((current) => step_from(current, -1));
      else if (event.key === "0") set_zoom(1);
      else return;
      event.preventDefault();
    }

    window.addEventListener("keydown", handle_key);
    return () => window.removeEventListener("keydown", handle_key);
  }, []);

  return {
    zoom,
    zoomIn: () => step(1),
    zoomOut: () => step(-1),
    fit: () => set_zoom(1),
    canZoomIn: zoom < ZOOMS[ZOOMS.length - 1],
    canZoomOut: zoom > ZOOMS[0],
  };
}
