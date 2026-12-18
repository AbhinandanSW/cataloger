import { db, schema } from "@/server/db/client";
import { REQUIRED_FIELDS } from "@/server/services/feed_parser";
import type { FeedRunSummary, FeedSummary } from "@/types/api";
import type { WorkspaceRole } from "@/types/enums";
import type { ProductFeed } from "@/types/models";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { require_workspace_role_by_id } from "@/server/auth/session";
import { bad_request, not_found } from "@/server/http/responses";

export const f = schema.product_feeds;

/** Loads a feed and checks the caller's role in its workspace (404 "Feed" for non-members). */
export async function require_feed(user_id: string, id: string, min_role: WorkspaceRole) {
  const [feed] = await db.select().from(f).where(eq(f.id, id));
  if (!feed) throw not_found("Feed");
  const access = await require_workspace_role_by_id(user_id, feed.workspaceId, min_role, "Feed");
  return { feed, ...access };
}

type RunRow = typeof schema.feed_sync_runs.$inferSelect;

export const to_run_summary = (r: RunRow): FeedRunSummary => ({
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
export async function to_feed_summaries(feeds: ProductFeed[]): Promise<FeedSummary[]> {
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
      .from(schema.feed_sync_runs)
      .where(inArray(schema.feed_sync_runs.feedId, ids))
      .orderBy(desc(schema.feed_sync_runs.startedAt))
      .limit(ids.length * 5),
    db
      .select({ feedId: sql<string>`${schema.jobs.payload}->>'feedId'` })
      .from(schema.jobs)
      .where(and(eq(schema.jobs.type, "feed.sync"), inArray(schema.jobs.status, ["queued", "running"]))),
  ]);
  const syncing = new Set(jobs.map((j) => j.feedId));

  return feeds.map((feed) => {
    const mine = counts.filter((c) => c.feedId === feed.id);
    const last_run = runs.find((r) => r.feedId === feed.id);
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
      lastRun: last_run ? to_run_summary(last_run) : null,
      syncing: syncing.has(feed.id),
    };
  });
}



export const feed_file_key = (feed_id: string) => `feeds/${feed_id}/source.txt`;

export function assert_required_mapped(mapping: Record<string, string | undefined>) {
  const missing = REQUIRED_FIELDS.filter((k) => !mapping[k]);
  if (missing.length) throw bad_request(`Map these fields first: ${missing.join(", ")}`, { fieldMapping: missing });
}
