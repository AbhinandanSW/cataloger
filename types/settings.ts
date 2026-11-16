import { z } from "zod";

/**
 * Viewer settings JSON stored on workspaces (and later folders / publications).
 * Resolved by inheritance: workspace -> folder -> publication; every field is optional
 * so a lower level only stores what it overrides. This schema validates the API body
 * and the "Edit as JSON" box in Settings > Viewer.
 */

export const SIDEBAR_ITEMS = ["contents", "pages", "products", "search", "saved", "share", "cart"] as const;
export type SidebarItemKey = (typeof SIDEBAR_ITEMS)[number];

export const SIDEBAR_LABELS: Record<SidebarItemKey, { label: string; help: string }> = {
  contents: { label: "Contents", help: "Table of contents (shown when the publication has one)" },
  pages: { label: "Pages", help: "Thumbnails of every page" },
  products: { label: "Products", help: "Every product with a hotspot on the pages on screen" },
  search: { label: "Search", help: "Find words across the catalog" },
  saved: { label: "Saved", help: "Products the reader saved with ♡" },
  share: { label: "Share", help: "Copy the link or use the phone's share sheet" },
  cart: { label: "Cart", help: "Built-in cart (add to cart, quantities, total); your custom code can take it over" },
};

/** Default rail: every item. */
export const DEFAULT_SIDEBAR: { key: SidebarItemKey; enabled: boolean }[] = [
  { key: "contents", enabled: true },
  { key: "pages", enabled: true },
  { key: "products", enabled: true },
  { key: "search", enabled: true },
  { key: "saved", enabled: true },
  { key: "share", enabled: true },
  { key: "cart", enabled: true },
];

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #15803d");

export const viewerSettingsSchema = z
  .object({
    language: z.string().max(10),
    currency: z.string().length(3),
    productFeedId: z.string(),
    theme: z
      .object({
        accentColor: hexColor,
        logoAssetId: z.string(),
        background: hexColor,
      })
      .partial(),
    /** Ordered rail items; items left out are hidden. */
    sidebar: z
      .array(z.object({ key: z.enum(SIDEBAR_ITEMS), enabled: z.boolean() }))
      .max(SIDEBAR_ITEMS.length)
      .refine((items) => new Set(items.map((i) => i.key)).size === items.length, "Each sidebar item may appear once"),
    defaultView: z.enum(["single", "double"]),
    navigation: z.enum(["flip", "scroll"]),
    rightToLeft: z.boolean(),
    showDownload: z.boolean(),
    showShare: z.boolean(),
    utm: z.record(z.string(), z.string()),
    /** Google Analytics 4 measurement ID (G-XXXXXXX): the reader also sends its events there. Empty = off. */
    googleAnalyticsId: z.union([z.literal(""), z.string().regex(/^G-[A-Z0-9]{4,16}$/, "Use a GA4 measurement ID like G-AB12CD34EF")]),
    /** Custom script run by the public viewer in a sandboxed frame (see components/FlipbookViewer/scriptHost.ts). */
    codeInjection: z.string().max(50_000),
  })
  .partial()
  .strict();

export type ViewerSettings = z.infer<typeof viewerSettingsSchema>;
export type WorkspaceSettings = ViewerSettings;
export type FolderSettings = ViewerSettings;
export type PublicationSettings = ViewerSettings;

/** Rail items to show, in order (unknown / missing settings fall back to the default). */
export function resolveSidebar(settings: ViewerSettings): SidebarItemKey[] {
  const items = settings.sidebar ?? DEFAULT_SIDEBAR;
  const keys = items.filter((i) => i.enabled).map((i) => i.key);
  // Items added later appear in sidebars saved before they existed: contents first,
  // products after pages. (A saved sidebar keeps its own choice for the cart.)
  if (!items.some((i) => i.key === "contents")) keys.unshift("contents");
  if (!items.some((i) => i.key === "products")) {
    const at = keys.indexOf("pages");
    keys.splice(at >= 0 ? at + 1 : keys.length, 0, "products");
  }
  return keys;
}

/** Paths in object storage for each rendered page size. */
export type PageImageKeys = {
  thumb: string;
  md: string;
  lg: string;
  xl: string;
};

/** Feed column -> product field mapping, e.g. { sku: "id", price: "price" }. */
export const FEED_FIELDS = [
  "sku",
  "title",
  "description",
  "brand",
  "category",
  "price",
  "salePrice",
  "url",
  "images",
  "availability",
  "gtin",
] as const;
export type FeedField = (typeof FEED_FIELDS)[number];
export type FeedFieldMapping = Partial<Record<FeedField, string>>;
