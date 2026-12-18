import { z } from "zod";

/**
 * Viewer settings JSON stored on workspaces (and later folders / publications).
 * Resolved by inheritance: workspace -> folder -> publication; every field is optional
 * so a lower level only stores what it overrides. This schema validates the API body
 * and the "Edit as JSON" box in Settings > Viewer.
 */

export const SIDEBAR_ITEMS = ["contents", "pages", "overview", "products", "search", "saved", "share", "cart"] as const;
export type SidebarItemKey = (typeof SIDEBAR_ITEMS)[number];

export const SIDEBAR_LABELS: Record<SidebarItemKey, { label: string; help: string }> = {
  contents: { label: "Contents", help: "Table of contents (shown when the publication has one)" },
  pages: { label: "Pages", help: "Thumbnails of every page in a side drawer" },
  overview: { label: "All pages", help: "Every page as a full-screen grid of thumbnails" },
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
  { key: "overview", enabled: true },
  { key: "products", enabled: true },
  { key: "search", enabled: true },
  { key: "saved", enabled: true },
  { key: "share", enabled: true },
  { key: "cart", enabled: true },
];

/** How the reader moves from one page (or spread) to the next. */
export const PAGE_EFFECTS = ["slide", "flip", "fade", "none"] as const;
export type PageEffect = (typeof PAGE_EFFECTS)[number];
export const PAGE_EFFECT_LABELS: Record<PageEffect, { label: string; help: string }> = {
  slide: { label: "Slide", help: "Pages slide in from the side" },
  flip: { label: "Page flip", help: "Pages turn over like a printed catalog" },
  fade: { label: "Fade", help: "Pages fade into each other" },
  none: { label: "None", help: "Pages change at once" },
};

/** Where the reader shows the page number. */
export const PAGE_NUMBER_STYLES = ["bar", "counter", "onPage", "top", "hidden"] as const;
export type PageNumberStyle = (typeof PAGE_NUMBER_STYLES)[number];
export const PAGE_NUMBER_LABELS: Record<PageNumberStyle, { label: string; help: string }> = {
  bar: { label: "Page bar", help: "A bar under the pages with the number and a slider" },
  counter: { label: "Floating counter", help: "A small \"4–5 / 24\" label over the pages, no bar" },
  onPage: { label: "Under each page", help: "Each page shows its own number below it, no bar" },
  top: { label: "Top bar only", help: "\"Page 4–5 of 24\" in the top bar, no bar under the pages" },
  hidden: { label: "Hidden", help: "No page numbers and no bar" },
};

/** Where the reader's toolbar (the sidebar items) sits. */
export const TOOLBAR_POSITIONS = ["left", "right", "top", "bottom"] as const;
export type ToolbarPosition = (typeof TOOLBAR_POSITIONS)[number];
export const TOOLBAR_POSITION_LABELS: Record<ToolbarPosition, string> = { left: "Left", right: "Right", top: "Top", bottom: "Bottom" };

/** Docked: a bar along the edge that takes room from the pages. Floating: a rounded bar over the pages. */
export const TOOLBAR_STYLES = ["docked", "floating"] as const;
export type ToolbarStyle = (typeof TOOLBAR_STYLES)[number];
export const TOOLBAR_STYLE_LABELS: Record<ToolbarStyle, { label: string; help: string }> = {
  docked: { label: "Docked", help: "A bar along the edge of the reader" },
  floating: { label: "Floating", help: "A rounded bar over the pages" },
};

/** Whether readers see the toolbar and can hide it. */
export const TOOLBAR_VISIBILITY = ["always", "hidable", "startHidden", "hidden"] as const;
export type ToolbarVisibility = (typeof TOOLBAR_VISIBILITY)[number];
export const TOOLBAR_VISIBILITY_LABELS: Record<ToolbarVisibility, { label: string; help: string }> = {
  always: { label: "Always shown", help: "Readers can't hide it" },
  hidable: { label: "Shown, readers can hide it", help: "A small button hides and shows it" },
  startHidden: { label: "Hidden until opened", help: "Readers open it with a small menu button" },
  hidden: { label: "Off", help: "No toolbar at all: just the pages" },
};

export type ToolbarSettings = { position: ToolbarPosition; style: ToolbarStyle; visibility: ToolbarVisibility; labels: boolean };
export const DEFAULT_TOOLBAR: ToolbarSettings = { position: "left", style: "docked", visibility: "hidable", labels: true };

const hex_color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #15803d");

export const viewer_settings_schema = z
  .object({
    language: z.string().max(10),
    currency: z.string().length(3),
    productFeedId: z.string(),
    theme: z
      .object({
        accentColor: hex_color,
        logoAssetId: z.string(),
        background: hex_color,
      })
      .partial(),
    /** Ordered rail items; items left out are hidden. */
    sidebar: z
      .array(z.object({ key: z.enum(SIDEBAR_ITEMS), enabled: z.boolean() }))
      .max(SIDEBAR_ITEMS.length)
      .refine((items) => new Set(items.map((i) => i.key)).size === items.length, "Each sidebar item may appear once"),
    /** The toolbar's place, look and visibility (each key optional; defaults: DEFAULT_TOOLBAR). */
    toolbar: z
      .object({
        position: z.enum(TOOLBAR_POSITIONS),
        style: z.enum(TOOLBAR_STYLES),
        visibility: z.enum(TOOLBAR_VISIBILITY),
        labels: z.boolean(),
      })
      .partial(),
    defaultView: z.enum(["single", "double"]),
    navigation: z.enum(["flip", "scroll"]),
    /** Page change animation (default: slide). */
    pageEffect: z.enum(PAGE_EFFECTS),
    /** Where the page number shows (default: bar). */
    pageNumbers: z.enum(PAGE_NUMBER_STYLES),
    /** Readers can place orders from the built-in cart after confirming their email (default: on). */
    orders: z.boolean(),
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

export type ViewerSettings = z.infer<typeof viewer_settings_schema>;
export type WorkspaceSettings = ViewerSettings;
export type FolderSettings = ViewerSettings;
export type PublicationSettings = ViewerSettings;

/** Rail items to show, in order (unknown / missing settings fall back to the default). */
export function resolve_sidebar(settings: ViewerSettings): SidebarItemKey[] {
  const items = settings.sidebar ?? DEFAULT_SIDEBAR;
  const keys = items.filter((i) => i.enabled).map((i) => i.key);
  // Items added later appear in sidebars saved before they existed: contents first,
  // "all pages" and products after pages. (A saved sidebar keeps its own choice for the cart.)
  if (!items.some((i) => i.key === "contents")) keys.unshift("contents");
  for (const key of ["products", "overview"] as const) {
    if (items.some((i) => i.key === key)) continue;
    const at = keys.indexOf("pages");
    keys.splice(at >= 0 ? at + 1 : keys.length, 0, key);
  }
  return keys;
}

/** The toolbar settings with defaults filled in. */
export function resolve_toolbar(settings: ViewerSettings): ToolbarSettings {
  return { ...DEFAULT_TOOLBAR, ...settings.toolbar };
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
