import { z } from "zod";
import { catalog_recipe_schema, type CatalogRecipe } from "./catalog";
import {
  PUBLICATION_LAYOUTS,
  PUBLICATION_STATUSES,
  WORKSPACE_ROLES,
  FEED_SOURCE_TYPES,
  ANALYTICS_EVENT_TYPES,
  UPLOAD_CONTENT_TYPES,
  ORDER_STATUSES,
  type OrderStatus,
  type WorkspaceRole,
  type PublicationStatus,
  type ProcessingStatus,
  type PublicationLayout,
} from "./enums";
import { page_overlays_schema, toc_schema, type PageOverlays, type TocEntry } from "./overlay";
import { FEED_FIELDS, viewer_settings_schema, type FeedFieldMapping, type ViewerSettings } from "./settings";

/** Request bodies accepted by the API. Shared with the app for form validation. */

/** Emails are compared case-insensitively everywhere, so normalise them at the edge. */
const email_field = z.string().trim().toLowerCase().pipe(z.email());

export const signup_body = z.object({
  email: email_field,
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8).max(200),
});

export const update_me_body = z.object({
  name: z.string().trim().min(1).max(100),
});

export const change_password_body = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(200),
});

export const forgot_password_body = z.object({
  email: email_field,
});

export const reset_password_body = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(8).max(200),
});

export const login_body = z.object({
  email: email_field,
  password: z.string().min(1),
});

/** Second step of sign-in: a 6-digit code from the authenticator app, or a recovery code. */
export const login_two_step_body = z.object({
  challenge: z.string().min(20).max(200),
  code: z.string().trim().min(6).max(40),
});

export const enable_two_step_body = z.object({ code: z.string().trim().min(6).max(10) });
export const disable_two_step_body = z.object({ password: z.string().min(1) });

/** POST /auth/login answers this instead of signing in when the account uses two-step login. */
export type LoginTwoStepRequired = { twoStepRequired: true; challenge: string };
export type TwoStepStatus = { enabled: boolean; recoveryCodesLeft: number };
export type TwoStepSetup = { secret: string; otpauthUrl: string; qrSvg: string };

const workspace_slug_schema = z
  .string()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/, "Use lowercase letters, numbers and dashes");

export const create_workspace_body = z.object({
  name: z.string().trim().min(1).max(100),
  slug: workspace_slug_schema.optional(),
});


export const update_workspace_body = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  settings: viewer_settings_schema.optional(),
  /** merge (default): change only the keys sent. replace: the settings become exactly what is sent. */
  settingsMode: z.enum(["merge", "replace"]).default("merge"),
});

const assignable_role = z.enum(WORKSPACE_ROLES).exclude(["owner"]);

export const invite_member_body = z.object({
  email: email_field,
  role: assignable_role,
});

export const update_member_body = z.object({
  role: assignable_role,
});

export const create_folder_body = z.object({
  name: z.string().trim().min(1).max(100),
  parentId: z.string().nullable().optional(),
});

export const update_folder_body = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  parentId: z.string().nullable().optional(),
  position: z.number().int().optional(),
});

export const presign_upload_body = z.object({
  fileName: z.string().min(1),
  contentType: z.enum(UPLOAD_CONTENT_TYPES),
  size: z.number().int().positive(),
});

/** What auto-hotspotting looks for. */
export const detect_options_schema = z.object({
  /** Hotspot annotations: PDF comments whose text is hotspot JSON (Publitas format), placed where the comment is. */
  annotations: z.boolean().default(true),
  /** Link annotations already in the PDF. */
  links: z.boolean().default(true),
  /** Web addresses and emails printed as text. */
  urls: z.boolean().default(true),
  /** SKUs, GTINs, product URLs and titles from the workspace's product feeds. */
  products: z.boolean().default(true),
});
export type DetectOptions = z.infer<typeof detect_options_schema>;

/** POST /workspaces/:ws/catalogs — a catalog built from the product feed. */
export const create_catalog_body = z.object({
  name: z.string().trim().min(1).max(200),
  folderId: z.string().nullable().optional(),
  layout: z.enum(PUBLICATION_LAYOUTS).default("booklet"),
  recipe: catalog_recipe_schema,
});

/** POST /workspaces/:ws/catalogs/preview — one page of a recipe as a picture. */
export const catalog_preview_body = z.object({
  recipe: catalog_recipe_schema,
  page: z.number().int().min(0).max(2000).default(0),
});

export type CatalogPreview = {
  pageCount: number;
  page: number;
  pages: { kind: "cover" | "contents" | "divider" | "products" | "back"; label: string }[];
  /** Products found per section. */
  counts: { sectionId: string; products: number }[];
  warnings: string[];
  /** PNG data URL of the page. */
  image: string;
};

/** POST /publications/:id/rebuild — rebuild a catalog, optionally with a changed recipe. */
export const rebuild_catalog_body = z.object({ recipe: catalog_recipe_schema.optional() });

export const create_publication_body = z.object({
  name: z.string().trim().min(1).max(200),
  folderId: z.string().nullable().optional(),
  uploadKey: z.string().min(1),
  layout: z.enum(PUBLICATION_LAYOUTS).default("booklet"),
  /** Hotspots to create while converting. Default: PDF links only. */
  autoHotspots: detect_options_schema.optional(),
});

/** New page order as page ids; pages left out are deleted. */
export const reorder_pages_body = z.object({
  order: z.array(z.string().min(1)).min(1).max(5000),
});

/** Add the pages of an uploaded PDF after page `after` (0 = at the start). */
export const insert_pages_body = z.object({
  uploadKey: z.string().min(1),
  after: z.number().int().min(0),
  autoHotspots: detect_options_schema.optional(),
});

/** Swap the PDF; hotspots stay on the same page numbers. */
export const replace_pdf_body = z.object({
  uploadKey: z.string().min(1),
  autoHotspots: detect_options_schema.optional(),
});

export const import_overlays_body = z.object({
  fromPublicationId: z.string().min(1),
  mode: z.enum(["append", "replace"]).default("append"),
});

export const create_asset_body = z.object({
  uploadKey: z.string().min(1),
});

export const update_asset_body = z.object({
  fileName: z.string().trim().min(1).max(200),
});

export const list_assets_query = z.object({
  kind: z.enum(["image", "video"]).optional(),
  q: z.string().trim().max(200).optional(),
});

export const duplicate_publication_body = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  folderId: z.string().nullable().optional(),
});

export const detect_hotspots_body = detect_options_schema.extend({
  /** Only these pages (default: all). */
  pages: z.array(z.number().int().min(1)).max(5000).optional(),
});

/** Short public link /c/<alias>: lowercase letters, numbers and dashes, 3–60 long. */
export const alias_schema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/, "Use 3–60 lowercase letters, numbers and dashes");

export const update_publication_body = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  slug: z
    .string()
    .regex(/^[a-z0-9-]{2,120}$/)
    .optional(),
  folderId: z.string().nullable().optional(),
  layout: z.enum(PUBLICATION_LAYOUTS).optional(),
  /** Replaces the whole table of contents. */
  toc: toc_schema.optional(),
  /** Readers must enter this to open the publication; null removes the password. */
  password: z.string().min(4, "Use at least 4 characters").max(100).nullable().optional(),
  /** Short public link /c/<alias>; null removes it. */
  alias: alias_schema.nullable().optional(),
  /** Viewer settings for this publication only, over the workspace's. Replaces the stored overrides; {} = use the workspace's. */
  settings: viewer_settings_schema.optional(),
});

export const unlock_body = z.object({
  password: z.string().min(1).max(100),
});

export const list_publications_query = z.object({
  folder: z.string().optional(), // folder id, or "none" for unfiled
  status: z.enum(PUBLICATION_STATUSES).optional(),
  q: z.string().trim().max(200).optional(),
});

export const change_status_body = z.object({
  status: z.enum(PUBLICATION_STATUSES),
  at: z.iso.datetime().nullable().optional(), // schedule instead of applying now; null cancels the schedule
});

export const save_overlays_body = z.object({
  version: z.number().int().min(0), // must match current overlays_version
  overlays: page_overlays_schema,
});

export const resolve_products_body = z.object({
  publicationId: z.string().min(1),
  skus: z.array(z.string().min(1).max(200)).min(1).max(50),
});

export const viewer_events_body = z.object({
  publicationId: z.string().min(1),
  sessionId: z.string().min(8).max(64),
  events: z
    .array(
      z.object({
        type: z.enum(ANALYTICS_EVENT_TYPES),
        page: z.number().int().min(1).optional(),
        hotspotId: z.string().max(100).optional(),
        sku: z.string().max(200).optional(),
      }),
    )
    .min(1)
    .max(50),
});

const feed_mapping_schema = z.object(Object.fromEntries(FEED_FIELDS.map((k) => [k, z.string().min(1).optional()]))).partial() as z.ZodType<FeedFieldMapping>;

/** A feed comes from a URL (refreshed on a schedule) or an uploaded file (refreshed on upload). */
const feed_source = z.object({
  sourceType: z.enum(FEED_SOURCE_TYPES),
  sourceUrl: z.url().optional(),
  uploadKey: z.string().optional(),
});

/** Preview a new source (URL or upload) or an existing feed (feedId: reads its saved URL or file). */
export const preview_feed_body = feed_source
  .extend({ sourceType: z.enum(FEED_SOURCE_TYPES).optional(), feedId: z.string().optional() })
  .refine((b) => [b.sourceUrl, b.uploadKey, b.feedId].filter(Boolean).length === 1, "Give a feed URL, an uploaded file or a feed");

export const create_feed_body = feed_source
  .extend({
    name: z.string().trim().min(1).max(100),
    fieldMapping: feed_mapping_schema,
    currency: z.string().length(3).default("EUR"),
    syncIntervalMinutes: z.number().int().min(15).max(10080).default(60),
  })
  .refine((b) => !!b.sourceUrl !== !!b.uploadKey, "Give a feed URL or an uploaded file");

export const update_feed_body = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  sourceUrl: z.url().optional(),
  sourceType: z.enum(FEED_SOURCE_TYPES).optional(),
  uploadKey: z.string().optional(),
  fieldMapping: feed_mapping_schema.optional(),
  currency: z.string().length(3).optional(),
  syncIntervalMinutes: z.number().int().min(15).max(10080).optional(),
});

export type FeedPreview = {
  type: "tsv" | "csv" | "xml";
  columns: string[];
  sample: Record<string, string>[];
  totalRows: number;
  suggested: FeedFieldMapping;
};

export type FeedRunSummary = {
  id: string;
  status: "running" | "ok" | "failed";
  added: number;
  updated: number;
  deactivated: number;
  errors: { row?: number; message: string }[];
  startedAt: string;
  finishedAt: string | null;
};

export type FeedSummary = {
  id: string;
  name: string;
  sourceType: "tsv" | "csv" | "xml";
  sourceUrl: string | null;
  isFile: boolean;
  fieldMapping: FeedFieldMapping;
  currency: string;
  syncIntervalMinutes: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  productCount: number;
  activeCount: number;
  lastRun: FeedRunSummary | null;
  syncing: boolean;
};

export type ProductListItem = {
  id: string;
  sku: string;
  title: string;
  brand: string | null;
  price: number | null;
  salePrice: number | null;
  currency: string;
  image: string | null;
  url: string | null;
  availability: string | null;
  active: boolean;
  feedName: string;
};

// ---- responses -------------------------------------------------------------

export type WorkspaceSummary = { id: string; name: string; slug: string; role: WorkspaceRole };

export type MeResponse = {
  user: { id: string; email: string; name: string };
  workspaces: WorkspaceSummary[];
};

export type WorkspaceResponse = {
  workspace: { id: string; name: string; slug: string; settings: ViewerSettings; createdAt: string };
  role: WorkspaceRole;
};

export type MemberResponse = {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: string;
};

export type FolderNode = {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  publicationCount: number;
  children: FolderNode[];
};

export type PresignResponse = { uploadKey: string; uploadUrl: string; maxBytes: number };

/**
 * POST /uploads/multipart (same body as presign): a large file sent in parts. PUT each part to
 * `/uploads/:key/parts/:n` (n from 1), then POST `/uploads/:key/complete`. GET
 * `/uploads/:key/parts` lists the parts already received, to resume after a reload.
 */
export type MultipartUploadResponse = { uploadKey: string; partSize: number; partCount: number; maxBytes: number; doneParts: number[] };

/** One card in the publication list. */
export type PublicationSummary = {
  /** Readers need a password to open it. */
  passwordProtected: boolean;
  id: string;
  name: string;
  slug: string;
  folderId: string | null;
  status: PublicationStatus;
  processingStatus: ProcessingStatus;
  processingProgress: number;
  processingError: string | null;
  pageCount: number;
  layout: PublicationLayout;
  coverUrl: string | null;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  updatedAt: string;
  createdAt: string;
};

export type PublicationDetail = PublicationSummary & {
  workspaceSlug: string;
  viewerUrl: string;
  publishedVersion: number | null;
  toc: TocEntry[];
  /** How the catalog was built from the product feed (Create catalog); null for uploaded PDFs. */
  recipe: CatalogRecipe | null;
  /** Short public link /c/<alias>, if set. */
  alias: string | null;
  /** Viewer settings this publication overrides (the rest come from the workspace). */
  settings: ViewerSettings;
  /** Scheduled status changes (ISO), if any. */
  publishAt: string | null;
  unpublishAt: string | null;
};

export type ProgressResponse = Pick<
  PublicationSummary,
  "processingStatus" | "processingProgress" | "processingError" | "pageCount"
>;

export type PageImages = { thumb: string; md: string; lg: string; xl: string };

/** A page as the editor sees it (draft overlays). */
export type EditorPage = {
  /** Stable row id (page numbers change when pages are reordered). */
  id: string;
  pageNumber: number;
  width: number;
  height: number;
  images: PageImages | null;
  overlays: PageOverlays;
  overlaysVersion: number;
};

/** A page as the viewer sees it (published overlays). */
export type ViewerPage = {
  pageNumber: number;
  width: number;
  height: number;
  images: PageImages;
  overlays: PageOverlays;
};

/** What the viewer knows about every page up front: size and thumbnail (no hotspots). */
export type ViewerPageMeta = { pageNumber: number; width: number; height: number; thumb: string };

/** Pages are fetched in chunks of this many (GET /v/:ws/:slug/pages). */
export const VIEWER_CHUNK_SIZE = 24;

/** One chunk of full pages, with the media library assets their hotspots use. */
export type ViewerPagesChunk = { pages: ViewerPage[]; assets: Record<string, ViewerAsset> };

export const viewer_pages_query = z.object({
  from: z.coerce.number().int().min(1),
  count: z.coerce.number().int().min(1).max(100).default(VIEWER_CHUNK_SIZE),
  preview: z.enum(["1"]).optional(),
  v: z.string().max(20).optional(), // version, only to make the URL unique per published version
});

export type ViewerManifest = {
  publication: { id: string; name: string; slug: string; layout: PublicationLayout; pageCount: number };
  workspace: { name: string; slug: string };
  version: number | null; // null = draft preview
  /** Size and thumbnail of every page; full images and hotspots come in chunks. */
  pages: ViewerPageMeta[];
  toc: TocEntry[];
  settings: ViewerSettings;
};

/** Product as shown in the viewer's product panel. */
/** Categories and brands of a workspace's active products, with how many each has. */
export type ProductFacets = { total: number; categories: { name: string; count: number }[]; brands: { name: string; count: number }[] };

export type ProductCard = {
  sku: string;
  title: string;
  description: string | null;
  price: number | null;
  salePrice: number | null;
  currency: string;
  url: string | null;
  images: string[];
  availability: string | null;
};

export type VersionSummary = { version: number; publishedAt: string; publishedBy: string };

export type AnalyticsTotals = {
  views: number;
  visitors: number;
  pageViews: number;
  hotspotClicks: number;
  productClicks: number;
  shopClicks: number;
};

export type PublicationAnalytics = {
  from: string;
  to: string;
  totals: AnalyticsTotals;
  daily: { date: string; views: number; clicks: number }[];
  topPages: { page: number; views: number }[];
  topHotspots: { hotspotId: string; clicks: number }[];
  topProducts: { sku: string; clicks: number; title: string | null }[];
  devices: { device: string; sessions: number }[];
};

export type WorkspaceAnalytics = {
  from: string;
  to: string;
  totals: AnalyticsTotals;
  daily: { date: string; views: number; clicks: number }[];
  publications: ({ id: string; name: string; status: PublicationStatus } & AnalyticsTotals)[];
};

/** Standard error body returned by every API endpoint. */
export type JobResponse<R = Record<string, unknown>> = {
  id: string;
  type: string;
  status: "queued" | "running" | "done" | "failed";
  error: string | null;
  result: R | null;
};

/** Result of a hotspots.detect job. */
export type DetectHotspotsResult = {
  pagesScanned: number;
  pagesChanged: number;
  /** Pages skipped because someone saved them while detection ran. */
  pagesSkipped: number;
  added: { links: number; urls: number; products: number; annotations: number };
  catalogSize: number;
};

/** A live publication in a workspace's public archive. */
export type ArchiveItem = { name: string; slug: string; coverUrl: string | null; pageCount: number; publishedAt: string | null; locked: boolean };
export type ArchiveResponse = { workspace: { name: string; slug: string }; items: ArchiveItem[] };

/** A file in the workspace media library. */
export type AssetItem = {
  id: string;
  kind: "image" | "video";
  fileName: string;
  url: string;
  /** Small preview; null for videos (no poster frame is extracted). */
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
  size: number;
  createdAt: string;
};

/** What the viewer needs to show an asset used by a hotspot. */
export type ViewerAsset = { kind: "image" | "video"; url: string; thumbUrl: string | null; width: number | null; height: number | null };

export type ApiError = {
  error: { code: string; message: string; details?: unknown };
};

/** Publication list: items plus how many publications have each status (for the filter chips). */
export type PublicationListResponse = Paged<PublicationSummary> & { counts: Record<PublicationStatus, number> };

/** Paged list response. */
export type Paged<T> = { items: T[]; nextCursor: string | null };

// ---- API keys ----------------------------------------------------------------

export const API_KEY_ACCESS = ["read", "write"] as const;
export type ApiKeyAccess = (typeof API_KEY_ACCESS)[number];

export const create_api_key_body = z.object({
  name: z.string().trim().min(1, "Give the key a name").max(80),
  access: z.enum(API_KEY_ACCESS).default("read"),
});

export type ApiKeySummary = {
  id: string;
  name: string;
  /** First characters of the key, to recognise it (the full key is shown once). */
  prefix: string;
  access: ApiKeyAccess;
  createdBy: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

/** POST /workspaces/:ws/api-keys: the full key, shown once. */
export type CreatedApiKey = { apiKey: ApiKeySummary; key: string };

// ---- short links + orders (reader checkout, Sales) ------------------------------

/** POST /v/checkout/code: email a one-time code to the buyer. */
export const checkout_code_body = z.object({
  publicationId: z.string().min(1),
  email: email_field,
});
export type CheckoutCodeResponse = {
  codeId: string;
  email: string;
  expiresInMinutes: number;
  /** Only in local and demo setups: the fixed code to use (see CHECKOUT_TEST_CODE). */
  testCode?: string;
  /** Set when email codes are off (NEXT_PUBLIC_CHECKOUT_EMAIL_CODES=off): no code step, order straight away. */
  verified?: CheckoutVerifyResponse;
};

/** POST /v/checkout/verify: the code from the email -> a checkout token. */
export const checkout_verify_body = z.object({
  codeId: z.string().min(1),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from the email"),
});
export type CheckoutVerifyResponse = { token: string; email: string; expiresAt: string };

/** POST /v/orders: place an order. Prices come from the product feed, never from the browser. */
export const place_order_body = z.object({
  publicationId: z.string().min(1),
  token: z.string().min(20),
  items: z
    .array(z.object({ sku: z.string().min(1).max(200), qty: z.number().int().min(1).max(99) }))
    .min(1, "The cart is empty")
    .max(100),
  name: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  note: z.string().trim().max(1000).optional(),
});

export type OrderLine = { sku: string; title: string; qty: number; price: number | null; image: string | null; url: string | null };

export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  email: string;
  name: string | null;
  publicationId: string | null;
  publicationName: string;
  itemCount: number;
  currency: string;
  total: number;
  createdAt: string;
};

export type OrderDetail = OrderSummary & {
  phone: string | null;
  note: string | null;
  items: OrderLine[];
  externalId: string | null;
  syncedAt: string | null;
  updatedAt: string;
};

/** What the buyer sees after placing an order. */
export type PlacedOrder = { number: string; email: string; total: number; currency: string; itemCount: number };

export type OrderListResponse = Paged<OrderSummary> & { counts: Record<OrderStatus, number> };

/** PATCH /orders/:id: the team moves an order along; an integration records where it copied it. */
export const update_order_body = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  externalId: z.string().trim().max(200).nullable().optional(),
  /** true: mark synced now; false: clear (sync again). */
  synced: z.boolean().optional(),
});

/** GET /admin/jobs (platform admins): the job queue and the server's memory. */
export type JobsStatusResponse = {
  counts: { status: string; type: string; n: number }[];
  jobs: {
    id: string;
    type: string;
    status: string;
    attempts: number;
    maxAttempts: number;
    workspace: string | null;
    publication: string | null;
    pagesDone: number | null;
    pageCount: number | null;
    /** Seconds since it started running (running) or became due (queued). */
    seconds: number | null;
    lastError: string | null;
  }[];
  memory: { rssMb: number; peakRssMb: number; heapMb: number };
  time: string;
};
