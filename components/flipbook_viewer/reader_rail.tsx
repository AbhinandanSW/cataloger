import { cn } from "@/common/cn";
import type { SidebarItemKey } from "@/types/settings";
import { RailButton, ShareButton } from "./rail";
import { RAIL_ICONS } from "./rail_icons";
import type { Panel } from "./types";

type ReaderRailProps = {
  items: SidebarItemKey[];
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
  /** Embedded on another site: a slimmer rail. */
  embed: boolean;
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

/** The reader's left rail, with the items the workspace turned on, in its order. */
export function ReaderRail({ items, panel, onPanel, gridOpen, onGrid, hasContents, canSearch, productCount, savedCount, cartCount, onCart, embed }: ReaderRailProps) {
  const badges: Partial<Record<SidebarItemKey, number>> = { products: productCount, saved: savedCount, cart: cartCount };

  return (
    <nav aria-label="Reader tools" className={cn("flex w-[52px] flex-none flex-col items-center gap-1 border-r border-reader-line bg-reader-panel py-2.5", embed ? "min-[761px]:w-14" : "min-[761px]:w-[68px]")}>
      {items.map((key) => {
        if (key === "share") return <ShareButton key={key} />;
        if (key === "contents" && !hasContents) return null;
        if (key === "search" && !canSearch) return null;

        const on = key === "overview" ? gridOpen : panel === key;
        const click = key === "overview" ? onGrid : key === "cart" ? onCart : () => onPanel(key);

        return <RailButton key={key} label={LABELS[key]} icon={RAIL_ICONS[key]} on={on} badge={badges[key] || undefined} onClick={click} />;
      })}
    </nav>
  );
}
