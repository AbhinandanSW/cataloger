import { AppWindow, Code, FileSymlink, Image as ImageIcon, Images, Link2, ShoppingBag, Video, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import type { HotspotAction } from "@/types/overlay";

type ActionType = HotspotAction["type"];

/** Each hotspot type has its own colour on the canvas and in the layer list. */
export const HOTSPOT_COLORS: Record<ActionType, string> = {
  product: "#f26b1d",
  link: "#7c5cd6",
  page: "#3b7bd6",
  video: "#e2702a",
  image: "#b0466a",
  slideshow: "#b0466a",
  external: "#14958f",
  custom: "#64748b",
};

/** Hotspots with a problem (missing link, unknown page…) are drawn in red. */
export const ISSUE_COLOR = "#dc3c3c";

export const HOTSPOT_ICONS: Record<ActionType, LucideIcon> = {
  product: ShoppingBag,
  link: Link2,
  page: FileSymlink,
  video: Video,
  image: ImageIcon,
  slideshow: Images,
  external: AppWindow,
  custom: Code,
};

/** Sets `--c`, the colour that `border-(--c)` and friends read. */
export const color_var = (color: string) => ({ "--c": color }) as CSSProperties;
