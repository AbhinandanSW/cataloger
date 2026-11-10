import { z } from "zod";

/**
 * Viewer settings JSON stored on workspaces (and later folders / publications).
 * Resolved by inheritance: workspace -> folder -> publication; every field is optional
 * so a lower level only stores what it overrides. This schema validates the API body
 * and the "Edit as JSON" box in Settings > Viewer.
 */

export const SIDEBAR_ITEMS = ["contents", "pages", "search", "saved", "share", "cart"] as const;
export type SidebarItemKey = (typeof SIDEBAR_ITEMS)[number];

export const SIDEBAR_LABELS: Record<SidebarItemKey, { label: string; help: string }> = {
  contents: { label: "Contents", help: "Table of contents (shown when the publication has one)" },
  pages: { label: "Pages", help: "Thumbnails of every page" },
  search: { label: "Search", help: "Find words across the catalog" },
  saved: { label: "Saved", help: "Products the reader saved with ♡" },
  share: { label: "Share", help: "Copy the link or use the phone's share sheet" },
  cart: { label: "Cart", help: "Cart button for your custom code (setCartCount / on('cart'))" },
};

/** Default rail: everything except the cart, which needs custom code to be useful. */
export const DEFAULT_SIDEBAR: { key: SidebarItemKey; enabled: boolean }[] = [
  { key: "contents", enabled: true },
  { key: "pages", enabled: true },
  { key: "search", enabled: true },
  { key: "saved", enabled: true },
  { key: "share", enabled: true },
  { key: "cart", enabled: false },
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
  // "contents" came later: sidebars saved before it existed get it first.
  return items.some((i) => i.key === "contents") ? keys : ["contents", ...keys];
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
