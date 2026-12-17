import { Grid3x3, Heart, LayoutGrid, Search, Share2, ShoppingCart, TableOfContents, Tag, type LucideIcon } from "lucide-react";
import type { SidebarItemKey } from "@/types/settings";

/** Icons of the reader's sidebar items; the settings form and its preview use the same ones. */
export const RAIL_ICONS: Record<SidebarItemKey, LucideIcon> = {
  contents: TableOfContents,
  pages: LayoutGrid,
  overview: Grid3x3,
  products: Tag,
  search: Search,
  saved: Heart,
  share: Share2,
  cart: ShoppingCart,
};
