// Row types inferred from the database schema. Type-only import, so this file
// is safe to use from client components (no database code is bundled).
import type * as s from "@/server/db/schema";

export type User = typeof s.users.$inferSelect;
export type PublicUser = Pick<User, "id" | "email" | "name">;
export type Workspace = typeof s.workspaces.$inferSelect;
export type WorkspaceMember = typeof s.workspace_members.$inferSelect;
export type Folder = typeof s.folders.$inferSelect;
export type Publication = typeof s.publications.$inferSelect;
export type PublicationSource = typeof s.publication_sources.$inferSelect;
export type PublicationPage = typeof s.publication_pages.$inferSelect;
export type PublicationSnapshot = typeof s.publication_snapshots.$inferSelect;
export type Asset = typeof s.assets.$inferSelect;
export type ProductFeed = typeof s.product_feeds.$inferSelect;
export type Product = typeof s.products.$inferSelect;
export type FeedSyncRun = typeof s.feed_sync_runs.$inferSelect;
export type AnalyticsEvent = typeof s.analytics_events.$inferSelect;
export type Job = typeof s.jobs.$inferSelect;
export type Order = typeof s.orders.$inferSelect;
export type CheckoutCode = typeof s.checkout_codes.$inferSelect;
