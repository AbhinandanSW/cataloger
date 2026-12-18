import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Menu } from "lucide-react";
import { cn } from "@/common/cn";
import type { SidebarItemKey, ToolbarSettings } from "@/types/settings";
import { RailButton, ShareButton, type RailLayout } from "./rail";
import { RAIL_ICONS } from "./rail_icons";
import type { Panel } from "./types";

type ReaderRailProps = {
  items: SidebarItemKey[];
  toolbar: ToolbarSettings;
  panel: Panel;
  onPanel: (panel: Exclude<Panel, null>) => void;
  gridOpen: boolean;
  onGrid: () => void;
  /** Hides items with nothing to show. */
  hasContents: boolean;
  /** Search reads the published text, which drafts do not have yet. */
  canSearch: boolean;
  productCount: number;
  savedCount: number;
  cartCount: number;
  onCart: () => void;
  /** Set when readers may hide the toolbar. */
  onHide?: () => void;
};

const LABELS: Record<Exclude<SidebarItemKey, "share">, string> = {
  contents: "Contents",
  pages: "Pages",
  overview: "All pages",
  products: "Products",
  search: "Search",
  saved: "Saved",
  cart: "Cart",
};

/** The chevron that hides the bar points to the edge it goes to. */
const HIDE_ICONS = { left: ChevronLeft, right: ChevronRight, top: ChevronUp, bottom: ChevronDown };

/** Where a floating bar sits over the pages (side bars at the top, clear of the page-turn arrows). */
const FLOATING_PLACE = {
  left: "absolute left-3 top-3",
  right: "absolute right-3 top-3",
  // Centred with auto margins, not left-1/2 + translate: that would cap the bar at half the width.
  top: "absolute inset-x-0 top-3 mx-auto w-fit",
  bottom: "absolute inset-x-0 bottom-3 mx-auto w-fit",
};

/** Docked bars: a border on the side that faces the pages. */
const DOCKED_EDGE = { left: "border-r", right: "border-l", top: "border-b", bottom: "border-t" };

/**
 * The reader's toolbar with the items the workspace turned on, in its order. Its position,
 * look (docked or floating), labels and whether readers can hide it come from Settings › Viewer.
 */
export function ReaderRail({ items, toolbar, panel, onPanel, gridOpen, onGrid, hasContents, canSearch, productCount, savedCount, cartCount, onCart, onHide }: ReaderRailProps) {
  const badges: Partial<Record<SidebarItemKey, number>> = { products: productCount, saved: savedCount, cart: cartCount };
  const horizontal = toolbar.position === "top" || toolbar.position === "bottom";
  const floating = toolbar.style === "floating";
  const layout: RailLayout = { horizontal, labels: toolbar.labels };
  const HideIcon = HIDE_ICONS[toolbar.position];

  return (
    <nav
      aria-label="Reader tools"
      className={cn(
        "z-5 flex items-center gap-1 bg-reader-bar",
        horizontal ? "flex-row overflow-x-auto px-2 py-1.5 [scrollbar-width:none]" : "flex-col overflow-y-auto px-1 py-2.5 [scrollbar-width:none]",
        floating
          ? cn(FLOATING_PLACE[toolbar.position], "max-h-[calc(100%-24px)] max-w-[calc(100%-24px)] rounded-2xl border border-reader-line shadow-[0_10px_30px_rgba(0,0,0,0.14)]")
          : cn("flex-none border-reader-line", DOCKED_EDGE[toolbar.position], horizontal && "justify-center"),
      )}
    >
      {items.map((key) => {
        if (key === "share") return <ShareButton key={key} layout={layout} />;
        if (key === "contents" && !hasContents) return null;
        if (key === "search" && !canSearch) return null;

        const on = key === "overview" ? gridOpen : panel === key;
        const click = key === "overview" ? onGrid : key === "cart" ? onCart : () => onPanel(key);

        return <RailButton key={key} label={LABELS[key]} icon={RAIL_ICONS[key]} on={on} badge={badges[key] || undefined} onClick={click} layout={layout} />;
      })}
      {onHide && (
        <button
          type="button"
          onClick={onHide}
          aria-label="Hide toolbar"
          title="Hide toolbar"
          className={cn(
            "grid flex-none cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-reader-muted hover:bg-black/5 hover:text-reader-ink",
            horizontal ? "h-10 w-7 border-l border-reader-line min-[761px]:ml-1 min-[761px]:w-8" : "mt-1 h-8 w-10",
          )}
        >
          <HideIcon size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </nav>
  );
}

/** The small button that brings a hidden toolbar back, in the corner where the bar lives. */
export function ShowToolbarButton({ position, onShow }: { position: ToolbarSettings["position"]; onShow: () => void }) {
  const place = { left: "left-3 top-3", right: "right-3 top-3", top: "left-1/2 top-3 -translate-x-1/2", bottom: "bottom-3 left-1/2 -translate-x-1/2" }[position];
  return (
    <button
      type="button"
      onClick={onShow}
      aria-label="Show toolbar"
      title="Show toolbar"
      className={cn(
        "absolute z-5 grid size-10 cursor-pointer place-items-center rounded-full border border-reader-line bg-reader-panel text-reader-ink shadow-[0_6px_18px_rgba(0,0,0,0.14)] hover:text-reader-accent",
        place,
      )}
    >
      <Menu size={18} strokeWidth={2} aria-hidden="true" />
    </button>
  );
}
