import type { ViewerAsset } from "@/types/api";
import type { Hotspot } from "@/types/overlay";

/**
 * Shared types of the reader: which sidebar panel / overlay is open, saved and cart items.
 */

export type Panel =
  "contents" | "pages" | "products" | "search" | "saved" | "cart" | null;

export const PANEL_TITLES: Record<Exclude<Panel, null>, string> = {
  contents: "Contents",
  pages: "Pages",
  products: "Products on these pages",
  search: "Search",
  saved: "Saved",
  cart: "Cart",
};

export type Overlay =
  | { kind: "products"; skus: string[]; hotspot: Hotspot }
  | { kind: "video"; src: { kind: "iframe" | "video"; src: string } }
  | { kind: "external"; url: string; maxWidth?: number; maxHeight?: number }
  | { kind: "images"; images: { url: string; alt: string }[]; index: number }
  | null;

export type SavedItem = {
  sku: string;
  title: string;
  image?: string;
  url?: string | null;
};

export type CartItem = {
  sku: string;
  title: string;
  image?: string;
  url?: string | null;
  price: number | null;
  currency: string;
  qty: number;
};

export type Assets = Record<string, ViewerAsset>;

export type OnScreenProduct = { sku: string; page: number; hotspot: Hotspot };
