// Row types inferred from the database schema. Type-only import, so this file
// is safe to use from client components (no database code is bundled).
import type * as s from "@/server/db/schema";

export type User = typeof s.users.$inferSelect;
export type PublicUser = Pick<User, "id" | "email" | "name">;
export type Workspace = typeof s.workspaces.$inferSelect;
export type WorkspaceMember = typeof s.workspaceMembers.$inferSelect;
export type Folder = typeof s.folders.$inferSelect;
export type Publication = typeof s.publications.$inferSelect;
export type PublicationSource = typeof s.publicationSources.$inferSelect;
export type PublicationPage = typeof s.publicationPages.$inferSelect;
export type PublicationSnapshot = typeof s.publicationSnapshots.$inferSelect;
export type Asset = typeof s.assets.$inferSelect;
export type ProductFeed = typeof s.productFeeds.$inferSelect;
export type Product = typeof s.products.$inferSelect;
export type FeedSyncRun = typeof s.feedSyncRuns.$inferSelect;
export type AnalyticsEvent = typeof s.analyticsEvents.$inferSelect;
export type Job = typeof s.jobs.$inferSelect;
export type Order = typeof s.orders.$inferSelect;
export type CheckoutCode = typeof s.checkoutCodes.$inferSelect;
