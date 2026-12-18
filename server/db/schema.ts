import {
  pgTable,
  text,
  integer,
  smallint,
  bigint,
  boolean,
  doublePrecision,
  jsonb,
  timestamp,
  primaryKey,
  uniqueIndex,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type {
  PublicationStatus,
  ProcessingStatus,
  PublicationLayout,
  WorkspaceRole,
  PageSplit,
  AssetKind,
  FeedSourceType,
  SyncRunStatus,
  JobType,
  JobStatus,
  PdfRunStatus,
  OrderStatus,
  AnalyticsEventType,
} from "@/types/enums";
import type { PageOverlays, TocEntry } from "@/types/overlay";
import type { CatalogRecipe } from "@/types/catalog";
import type { DetectOptions } from "@/types/api";
import type { PlanId, PlanOverrides } from "@/types/plans";
import type {
  WorkspaceSettings,
  FolderSettings,
  PublicationSettings,
  PageImageKeys,
  FeedFieldMapping,
} from "@/types/settings";

// ---- helpers ---------------------------------------------------------------

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/** Moments in time: timestamptz, read and written as JS Dates. */
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

const created_at = () => ts("created_at").notNull().defaultNow();

const updated_at = () =>
  ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date());

const json = <T>(name: string) => jsonb(name).$type<T>();

// ---- users & auth ----------------------------------------------------------

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  // Two-step login: base32 TOTP secret (set during setup, active once totpEnabledAt is set),
  // the last time step used (a code works once), and hashed one-time recovery codes.
  totpSecret: text("totp_secret"),
  totpEnabledAt: ts("totp_enabled_at"),
  totpLastStep: integer("totp_last_step"),
  recoveryCodes: json<string[]>("recovery_codes"),
  createdAt: created_at(),
  updatedAt: updated_at(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: created_at(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** One-time links for "forgot password" (only the token's hash is stored). */
export const password_resets = pgTable(
  "password_resets",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: created_at(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId)],
);

/** Password checked, waiting for the two-step code. The token goes to the browser once. */
export const login_challenges = pgTable(
  "login_challenges",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: ts("expires_at").notNull(),
    createdAt: created_at(),
  },
  (t) => [index("login_challenges_user_idx").on(t.userId)],
);

// ---- workspaces & folders --------------------------------------------------

export const workspaces = pgTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id),
  settings: json<WorkspaceSettings>("settings").notNull().default({}),
  customDomain: text("custom_domain"),
  /** Plan id (types/plans.ts) and per-workspace overrides set by a platform admin. */
  plan: text("plan").$type<PlanId>().notNull().default("free"),
  planOverrides: json<PlanOverrides>("plan_overrides").notNull().default({}),
  createdAt: created_at(),
  updatedAt: updated_at(),
});

/**
 * Keys for server-to-server API calls. Only a SHA-256 of the key is stored; `prefix` (the
 * first characters) lets people recognise a key. Access is "read" (viewer) or "write" (editor),
 * always limited to the key's own workspace.
 */
export const api_keys = pgTable(
  "api_keys",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    access: text("access").$type<"read" | "write">().notNull().default("read"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    lastUsedAt: ts("last_used_at"),
    revokedAt: ts("revoked_at"),
    createdAt: created_at(),
  },
  (t) => [index("api_keys_workspace_idx").on(t.workspaceId)],
);

export const workspace_members = pgTable(
  "workspace_members",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<WorkspaceRole>().notNull(),
    createdAt: created_at(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] })],
);

export const folders = pgTable(
  "folders",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnyPgColumn => folders.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    settings: json<FolderSettings>("settings").notNull().default({}),
    createdAt: created_at(),
    updatedAt: updated_at(),
  },
  (t) => [index("folders_workspace_idx").on(t.workspaceId, t.parentId)],
);

// ---- publications ----------------------------------------------------------

export const publications = pgTable(
  "publications",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    folderId: text("folder_id").references(() => folders.id, { onDelete: "set null" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    /** Short public link /c/<alias>, unique across all workspaces (null = none). */
    alias: text("alias").unique(),
    status: text("status").$type<PublicationStatus>().notNull().default("draft"),
    processingStatus: text("processing_status")
      .$type<ProcessingStatus>()
      .notNull()
      .default("queued"),
    processingProgress: integer("processing_progress").notNull().default(0),
    processingError: text("processing_error"),
    layout: text("layout").$type<PublicationLayout>().notNull().default("booklet"),
    pageCount: integer("page_count").notNull().default(0),
    currentSourceId: text("current_source_id"),
    publishedSnapshotId: text("published_snapshot_id"),
    /** The PDF conversion that is current; chunks of older runs stop (a newer upload supersedes them). */
    currentPdfRunId: text("current_pdf_run_id"),
    /** Bumped on every hotspot save; compared with publishedDraftVersion to show "unpublished changes". */
    draftVersion: integer("draft_version").notNull().default(0),
    publishedDraftVersion: integer("published_draft_version"),
    settings: json<PublicationSettings>("settings").notNull().default({}),
    /** Draft table of contents (copied into the snapshot on publish). */
    toc: json<TocEntry[]>("toc").notNull().default([]),
    /** Set when the catalog was built from the product feed (Create catalog); null for uploaded PDFs. */
    recipe: json<CatalogRecipe>("recipe"),
    passwordHash: text("password_hash"),
    publishAt: ts("publish_at"),
    unpublishAt: ts("unpublish_at"),
    publishedAt: ts("published_at"),
    archivedAt: ts("archived_at"),
    createdAt: created_at(),
    updatedAt: updated_at(),
  },
  (t) => [
    uniqueIndex("publications_workspace_slug_uq").on(t.workspaceId, t.slug),
    index("publications_folder_idx").on(t.workspaceId, t.folderId, t.status),
  ],
);

/** Every uploaded PDF version. "Replace PDF" adds a row; pages keep their hotspots. */
export const publication_sources = pgTable("publication_sources", {
  id: id(),
  publicationId: text("publication_id")
    .notNull()
    .references(() => publications.id, { onDelete: "cascade" }),
  fileKey: text("file_key").notNull(),
  fileName: text("file_name").notNull(),
  fileSize: integer("file_size").notNull(),
  pageCount: integer("page_count"),
  uploadedBy: text("uploaded_by")
    .notNull()
    .references(() => users.id),
  createdAt: created_at(),
});

export const publication_pages = pgTable(
  "publication_pages",
  {
    id: id(),
    publicationId: text("publication_id")
      .notNull()
      .references(() => publications.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    sourceId: text("source_id").references(() => publication_sources.id),
    sourcePage: integer("source_page").notNull(), // 0-based page index in the PDF
    split: text("split").$type<PageSplit>().notNull().default("full"),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    imageKeys: json<PageImageKeys>("image_keys"),
    text: text("text"),
    overlays: json<PageOverlays>("overlays")
      .notNull()
      .default({ schemaVersion: 1, items: [] }),
    overlaysVersion: integer("overlays_version").notNull().default(0),
    updatedBy: text("updated_by").references(() => users.id),
    updatedAt: updated_at(),
  },
  (t) => [uniqueIndex("pages_publication_number_uq").on(t.publicationId, t.pageNumber)],
);

/** Frozen copy of all pages + hotspots; this is what the viewer reads. */
export const publication_snapshots = pgTable(
  "publication_snapshots",
  {
    id: id(),
    publicationId: text("publication_id")
      .notNull()
      .references(() => publications.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    data: json<unknown>("data").notNull(),
    publishedBy: text("published_by")
      .notNull()
      .references(() => users.id),
    createdAt: created_at(),
  },
  (t) => [uniqueIndex("snapshots_publication_version_uq").on(t.publicationId, t.version)],
);

// ---- media -----------------------------------------------------------------

export const assets = pgTable(
  "assets",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    kind: text("kind").$type<AssetKind>().notNull(),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    width: integer("width"),
    height: integer("height"),
    durationMs: integer("duration_ms"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: created_at(),
  },
  (t) => [index("assets_workspace_idx").on(t.workspaceId)],
);

// ---- products & feeds ------------------------------------------------------

export const product_feeds = pgTable("product_feeds", {
  id: id(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sourceType: text("source_type").$type<FeedSourceType>().notNull(),
  sourceUrl: text("source_url"),
  /** Uploaded feed file in storage (instead of a URL). */
  fileKey: text("file_key"),
  fieldMapping: json<FeedFieldMapping>("field_mapping").notNull().default({}),
  currency: text("currency").notNull().default("EUR"),
  syncIntervalMinutes: integer("sync_interval_minutes").notNull().default(60),
  lastSyncedAt: ts("last_synced_at"),
  lastError: text("last_error"),
  createdAt: created_at(),
  updatedAt: updated_at(),
});

export const products = pgTable(
  "products",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    feedId: text("feed_id")
      .notNull()
      .references(() => product_feeds.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    brand: text("brand"),
    category: text("category"),
    price: doublePrecision("price"),
    salePrice: doublePrecision("sale_price"),
    url: text("url"),
    images: json<string[]>("images").notNull().default([]),
    availability: text("availability"),
    gtin: text("gtin"),
    active: boolean("active").notNull().default(true),
    extra: json<Record<string, string>>("extra").notNull().default({}),
    lastSeenAt: ts("last_seen_at"),
    createdAt: created_at(),
    updatedAt: updated_at(),
  },
  (t) => [
    uniqueIndex("products_feed_sku_uq").on(t.feedId, t.sku),
    index("products_workspace_sku_idx").on(t.workspaceId, t.sku),
  ],
);

export const feed_sync_runs = pgTable(
  "feed_sync_runs",
  {
    id: id(),
    feedId: text("feed_id")
      .notNull()
      .references(() => product_feeds.id, { onDelete: "cascade" }),
    status: text("status").$type<SyncRunStatus>().notNull().default("running"),
    added: integer("added").notNull().default(0),
    updated: integer("updated").notNull().default(0),
    deactivated: integer("deactivated").notNull().default(0),
    errors: json<{ row?: number; message: string }[]>("errors").notNull().default([]),
    startedAt: created_at(),
    finishedAt: ts("finished_at"),
  },
  (t) => [index("sync_runs_feed_idx").on(t.feedId, t.startedAt)],
);

/** Reverse index: which pages/hotspots reference a SKU. Rebuilt on overlay save. */
export const publication_product_refs = pgTable(
  "publication_product_refs",
  {
    publicationId: text("publication_id")
      .notNull()
      .references(() => publications.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    hotspotId: text("hotspot_id").notNull(),
    sku: text("sku").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.publicationId, t.pageNumber, t.hotspotId, t.sku] }),
    index("product_refs_sku_idx").on(t.sku),
  ],
);

// ---- analytics -------------------------------------------------------------

export const analytics_events = pgTable(
  "analytics_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    publicationId: text("publication_id")
      .notNull()
      .references(() => publications.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull(),
    type: text("type").$type<AnalyticsEventType>().notNull(),
    pageNumber: integer("page_number"),
    hotspotId: text("hotspot_id"),
    sku: text("sku"),
    device: text("device"),
    country: text("country"),
    referrer: text("referrer"),
    createdAt: created_at(),
  },
  (t) => [index("events_publication_time_idx").on(t.publicationId, t.createdAt)],
);

// ---- orders (reader checkout) ---------------------------------------------------

/**
 * A one-time code emailed to a reader at checkout. After the right code the reader gets a
 * checkout token (only its hash is stored) that lets them place orders for a while.
 */
export const checkout_codes = pgTable(
  "checkout_codes",
  {
    id: id(),
    publicationId: text("publication_id")
      .notNull()
      .references(() => publications.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: ts("expires_at").notNull(),
    verifiedAt: ts("verified_at"),
    tokenHash: text("token_hash").unique(),
    tokenExpiresAt: ts("token_expires_at"),
    createdAt: created_at(),
  },
  (t) => [index("checkout_codes_email_idx").on(t.email, t.createdAt)],
);

/** One line of an order, priced by the server from the product feed when the order was placed. */
export type OrderItem = {
  sku: string;
  title: string;
  qty: number;
  price: number | null;
  image: string | null;
  url: string | null;
};

/** Orders placed from a flipbook. Shown in the studio under Sales; synced elsewhere through the API. */
export const orders = pgTable(
  "orders",
  {
    id: id(),
    /** Short reference shown to the buyer and the team, e.g. CT-7F3K2Q. */
    number: text("number").notNull().unique(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    publicationId: text("publication_id").references(() => publications.id, { onDelete: "set null" }),
    publicationName: text("publication_name").notNull(),
    email: text("email").notNull(),
    name: text("name"),
    phone: text("phone"),
    note: text("note"),
    items: json<OrderItem[]>("items").notNull(),
    currency: text("currency").notNull(),
    total: doublePrecision("total").notNull(),
    status: text("status").$type<OrderStatus>().notNull().default("new"),
    /** Set by an integration that copied the order to another system (shop, ERP, CRM). */
    externalId: text("external_id"),
    syncedAt: ts("synced_at"),
    createdAt: created_at(),
    updatedAt: updated_at(),
  },
  (t) => [index("orders_workspace_time_idx").on(t.workspaceId, t.createdAt)],
);

// ---- background jobs (queue in Postgres, polled by worker/) -----------------

export const jobs = pgTable(
  "jobs",
  {
    id: id(),
    type: text("type").$type<JobType>().notNull(),
    payload: json<Record<string, unknown>>("payload").notNull().default({}),
    status: text("status").$type<JobStatus>().notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    lastError: text("last_error"),
    /** What a finished job reports back (e.g. hotspots added). */
    result: json<Record<string, unknown>>("result"),
    runAt: ts("run_at")
      .notNull()
      .defaultNow(),
    lockedAt: ts("locked_at"),
    /** For fair sharing: a workspace runs at most JOB_MAX_PER_WORKSPACE jobs at once. */
    workspaceId: text("workspace_id"),
    /** 0 interactive, 1 normal, 2 bulk (JOB_PRIORITY); lower runs first. */
    priority: smallint("priority").notNull().default(1),
    createdAt: created_at(),
    updatedAt: updated_at(),
  },
  (t) => [index("jobs_claim_idx").on(t.status, t.priority, t.runAt), index("jobs_workspace_status_idx").on(t.workspaceId, t.status)],
);

// ---- PDF conversion runs (one per upload, converted in chunks) ---------------

/** One output page planned by pdf.process: a PDF page, or half of a spread. */
export type PlannedPage = { sourcePage: number; split: PageSplit; width: number; height: number };

export const pdf_runs = pgTable(
  "pdf_runs",
  {
    id: id(),
    publicationId: text("publication_id")
      .notNull()
      .references(() => publications.id, { onDelete: "cascade" }),
    sourceId: text("source_id").notNull(),
    /** full: the publication's pages; insert: staged pages placed after insertAfter. */
    mode: text("mode").$type<"full" | "insert">().notNull(),
    insertAfter: integer("insert_after"),
    detect: json<DetectOptions>("detect").notNull(),
    /** Output pages in order (spreads already split). */
    pages: json<PlannedPage[]>("pages").notNull(),
    /** Page numbers whose existing hotspots are kept (re-processing, replacing the PDF). */
    keptPages: json<number[]>("kept_pages").notNull().default([]),
    sourcePageCount: integer("source_page_count").notNull(),
    chunksTotal: integer("chunks_total").notNull(),
    chunksDone: integer("chunks_done").notNull().default(0),
    /** Chunk numbers already counted in chunksDone, so a retried chunk is never counted twice. */
    doneChunks: json<number[]>("done_chunks").notNull().default([]),
    status: text("status").$type<PdfRunStatus>().notNull().default("converting"),
    createdAt: created_at(),
    updatedAt: updated_at(),
  },
  (t) => [index("pdf_runs_publication_idx").on(t.publicationId)],
);

// ---- rate limits (shared by every server instance) ---------------------------

/** Calls per key in the current window: see server/http/rate_limit.ts. */
export const rate_limits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    resetAt: ts("reset_at").notNull(),
  },
  (t) => [index("rate_limits_reset_idx").on(t.resetAt)],
);
