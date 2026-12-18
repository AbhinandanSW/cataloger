import { z } from "zod";

/**
 * Hotspot overlay JSON stored per page in `publication_pages.overlays`.
 * All coordinates are fractions of the page (0..1) so they survive zoom,
 * screen size and 1/2-page layouts.
 * These schemas are the single source of truth for editor, API and viewer:
 * the editor shows their messages, the API rejects anything they reject.
 */

const unit = z.number().min(0).max(1);

const rect_shape_schema = z.object({
  kind: z.literal("rect"),
  x: unit,
  y: unit,
  w: unit,
  h: unit,
});

// ---- field rules (messages are shown to editors as-is) -----------------------

/** Web address, email (mailto:) or phone (tel:). Blocks javascript: and friends. */
const link_url = z
  .string()
  .trim()
  .regex(
    /^(https?:\/\/[^\s/$.?#].[^\s]*|mailto:[^\s@]+@[^\s@]+|tel:\+?[\d\s()-]{3,})$/i,
    "Enter a web address, email (mailto:) or phone (tel:)",
  );

const web_url = z
  .string()
  .trim()
  .regex(/^https?:\/\/[^\s/$.?#].[^\s]*$/i, "Enter the address of the page to show");

const video_url = z
  .string()
  .trim()
  .regex(/(youtube\.com\/watch\?v=|youtu\.be\/|vimeo\.com\/\d+|\.mp4($|\?))/i, "Paste a YouTube, Vimeo or .mp4 link");

export const ACTION_KEY_RE = /^[a-z0-9_]+$/;

// ---- actions -------------------------------------------------------------

const hotspot_action_schema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("link"), url: link_url, newTab: z.boolean().default(true) }),
  z.object({ type: z.literal("page"), page: z.number().int().min(1, "Choose a page") }),
  z.object({
    type: z.literal("product"),
    skus: z.array(z.string().min(1)).min(1, "Add at least one product SKU"),
    /** overlay: side panel · modal: full-page product view · shop: product page in a new tab */
    open: z.enum(["overlay", "modal", "shop"]).default("overlay"),
    /** Show a small "Add to cart" button on the hotspot (adds the first product without opening it). */
    quickAdd: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("image"),
    assetId: z.string().min(1, "Choose an image"),
    alt: z.string().default(""),
    display: z.enum(["click", "embed", "both"]).default("click"),
  }),
  z.object({
    type: z.literal("video"),
    source: z.enum(["upload", "youtube", "vimeo"]),
    assetId: z.string().optional(), // when source = upload
    url: video_url.optional(), // when source = youtube / vimeo
    display: z.enum(["inline", "popup"]).default("popup"),
    autoplay: z.boolean().default(false),
  }),
  z.object({
    type: z.literal("external"),
    url: web_url,
    maxWidth: z.number().int().positive().optional(),
    maxHeight: z.number().int().positive().optional(),
  }),
  z.object({
    type: z.literal("slideshow"),
    assetIds: z.array(z.string().min(1)).min(1, "Add at least one image").max(10),
    intervalMs: z.number().int().min(1000).default(3000),
  }),
  z.object({
    type: z.literal("custom"),
    key: z.string().regex(ACTION_KEY_RE, "Action key may only use a–z, 0–9 and _"),
    config: z.record(z.string(), z.unknown()).default({}),
  }),
]);

export const hotspot_schema = z.object({
  id: z.string().min(1),
  shape: rect_shape_schema,
  style: z
    .object({
      icon: z.enum(["pulse", "tag", "hidden"]).default("pulse"),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      showOnHover: z.boolean().optional(),
    })
    .optional(),
  label: z.string().max(200).optional(),
  zIndex: z.number().int().default(0),
  action: hotspot_action_schema,
});

export const page_overlays_schema = z.object({
  schemaVersion: z.literal(1),
  items: z.array(hotspot_schema),
});

export type RectShape = z.infer<typeof rect_shape_schema>;
export type HotspotAction = z.infer<typeof hotspot_action_schema>;
export type HotspotActionType = HotspotAction["type"];
export type Hotspot = z.infer<typeof hotspot_schema>;
export type PageOverlays = z.infer<typeof page_overlays_schema>;

export const EMPTY_OVERLAYS: PageOverlays = { schemaVersion: 1, items: [] };

// ---- table of contents ----------------------------------------------------------

/** One line in a publication's table of contents; `level` indents it (0 = chapter). */
export const toc_entry_schema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(200),
  page: z.number().int().min(1),
  level: z.number().int().min(0).max(2),
});
export const toc_schema = z.array(toc_entry_schema).max(500);
export type TocEntry = z.infer<typeof toc_entry_schema>;
