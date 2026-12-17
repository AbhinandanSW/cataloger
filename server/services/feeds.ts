import { db, schema } from "@/server/db/client";
import { REQUIRED_FIELDS } from "@/server/services/feed_parser";
import type { FeedRunSummary, FeedSummary } from "@/types/api";
import type { WorkspaceRole } from "@/types/enums";
import type { ProductFeed } from "@/types/models";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { requireWorkspaceRoleById } from "@/server/auth/session";
import { badRequest, notFound } from "@/server/http/responses";

export const f = schema.productFeeds;

/** Loads a feed and checks the caller's role in its workspace (404 "Feed" for non-members). */
export async function requireFeed(userId: string, id: string, minRole: WorkspaceRole) {
  const [feed] = await db.select().from(f).where(eq(f.id, id));
  if (!feed) throw notFound("Feed");
  const access = await requireWorkspaceRoleById(userId, feed.workspaceId, minRole, "Feed");
  return { feed, ...access };
}

type RunRow = typeof schema.feedSyncRuns.$inferSelect;

export const toRunSummary = (r: RunRow): FeedRunSummary => ({
  id: r.id,
  status: r.status,
  added: r.added,
  updated: r.updated,
  deactivated: r.deactivated,
  errors: r.errors,
  startedAt: r.startedAt.toISOString(),
  finishedAt: r.finishedAt?.toISOString() ?? null,
});

/** API shape for several feeds at once (counts, last run, whether a sync is queued). */
export async function toFeedSummaries(feeds: ProductFeed[]): Promise<FeedSummary[]> {
  if (feeds.length === 0) return [];
  const ids = feeds.map((x) => x.id);
  const [counts, runs, jobs] = await Promise.all([
    db
      .select({ feedId: schema.products.feedId, active: schema.products.active, n: count() })
      .from(schema.products)
      .where(inArray(schema.products.feedId, ids))
      .groupBy(schema.products.feedId, schema.products.active),
    db
      .select()
      .from(schema.feedSyncRuns)
      .where(inArray(schema.feedSyncRuns.feedId, ids))
      .orderBy(desc(schema.feedSyncRuns.startedAt))
      .limit(ids.length * 5),
    db
      .select({ feedId: sql<string>`${schema.jobs.payload}->>'feedId'` })
      .from(schema.jobs)
      .where(and(eq(schema.jobs.type, "feed.sync"), inArray(schema.jobs.status, ["queued", "running"]))),
  ]);
  const syncing = new Set(jobs.map((j) => j.feedId));

  return feeds.map((feed) => {
    const mine = counts.filter((c) => c.feedId === feed.id);
    const lastRun = runs.find((r) => r.feedId === feed.id);
    return {
      id: feed.id,
      name: feed.name,
      sourceType: feed.sourceType as FeedSummary["sourceType"],
      sourceUrl: feed.sourceUrl,
      isFile: !!feed.fileKey,
      fieldMapping: feed.fieldMapping,
      currency: feed.currency,
      syncIntervalMinutes: feed.syncIntervalMinutes,
      lastSyncedAt: feed.lastSyncedAt?.toISOString() ?? null,
      lastError: feed.lastError,
      productCount: mine.reduce((n, c) => n + c.n, 0),
      activeCount: mine.filter((c) => c.active).reduce((n, c) => n + c.n, 0),
      lastRun: lastRun ? toRunSummary(lastRun) : null,
      syncing: syncing.has(feed.id),
    };
  });
}



export const feedFileKey = (feedId: string) => `feeds/${feedId}/source.txt`;

export function assertRequiredMapped(mapping: Record<string, string | undefined>) {
  const missing = REQUIRED_FIELDS.filter((k) => !mapping[k]);
  if (missing.length) throw badRequest(`Map these fields first: ${missing.join(", ")}`, { fieldMapping: missing });
}
