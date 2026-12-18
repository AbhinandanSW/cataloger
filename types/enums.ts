// Shared enum-like constants used by db, api, app and workers.

export const PUBLICATION_STATUSES = ["draft", "unlisted", "live", "archived"] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

/** Statuses readers can open (with a link). */
export const is_public_status = (s: PublicationStatus) => s === "live" || s === "unlisted";

export const PROCESSING_STATUSES = ["queued", "processing", "ready", "failed"] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const PUBLICATION_LAYOUTS = ["booklet", "single"] as const;
export type PublicationLayout = (typeof PUBLICATION_LAYOUTS)[number];

export const WORKSPACE_ROLES = ["owner", "admin", "editor", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const PAGE_SPLITS = ["full", "left", "right"] as const;
export type PageSplit = (typeof PAGE_SPLITS)[number];

export const ASSET_KINDS = ["image", "video"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

/** Feed formats we parse today (Google Sheets = its CSV export URL; Shopify connector comes later). */
export const FEED_SOURCE_TYPES = ["tsv", "csv", "xml"] as const;
export type FeedSourceType = (typeof FEED_SOURCE_TYPES)[number];

export const SYNC_RUN_STATUSES = ["running", "ok", "failed"] as const;
export type SyncRunStatus = (typeof SYNC_RUN_STATUSES)[number];

/** pdf.process inspects a PDF and plans it; pdf.chunk converts a range of its pages; pdf.finalize finishes the run. */
export const JOB_TYPES = ["pdf.process", "pdf.chunk", "pdf.finalize", "feed.sync", "hotspots.detect", "catalog.build"] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_STATUSES = ["queued", "running", "done", "failed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Job priority: interactive work first, then normal, then bulk. Lower runs first. */
export const JOB_PRIORITY = { interactive: 0, normal: 1, bulk: 2 } as const;

export const PDF_RUN_STATUSES = ["converting", "done", "failed", "superseded"] as const;
export type PdfRunStatus = (typeof PDF_RUN_STATUSES)[number];

/** Order lifecycle in Sales: new -> confirmed -> fulfilled, or cancelled. */
export const ORDER_STATUSES = ["new", "confirmed", "fulfilled", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ANALYTICS_EVENT_TYPES = ["view", "page", "hotspot", "product", "cta"] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

/** Image sizes rendered for every page (longest edge, px). */
export const PAGE_IMAGE_SIZES = { thumb: 200, md: 1200, lg: 1800, xl: 2400 } as const;
export type PageImageSize = keyof typeof PAGE_IMAGE_SIZES;

/** File types and size limits for direct uploads (checked in the browser and by the API). */
export const UPLOAD_CONTENT_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "video/mp4",
  "text/feed", // product feed file (CSV, TSV or XML; the format is detected from the content)
] as const;
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];
const MB = 1024 * 1024;
export const max_upload_bytes = (type: UploadContentType): number =>
  type === "application/pdf" ? 2048 * MB : type === "video/mp4" ? 200 * MB : type === "text/feed" ? 100 * MB : 20 * MB;
