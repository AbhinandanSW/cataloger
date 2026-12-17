import { and, eq, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { enqueueJob } from "@/server/services/jobs";
import { detectType, mapRow, parseFeed, readFeedSource, type MappedProduct } from "@/server/services/feed_parser";
import type { ClaimedJob } from "@/worker/queue";

const p = schema.products;
const BATCH = 500;
const MAX_ERRORS = 50;

/**
 * feed.sync — Payload: { feedId }
 *  1. Start a feed_sync_runs row.
 *  2. Read the feed (URL or uploaded file), parse TSV / CSV / XML, map columns.
 *  3. Upsert products by (feed_id, sku) in batches; count added vs updated.
 *  4. Products not in this run are switched off (never deleted, hotspots keep their SKU).
 *  5. Finish the run with counts and up to 50 row errors.
 */
export async function syncFeed(job: ClaimedJob): Promise<void> {
  const feedId = String(job.payload.feedId);
  const [feed] = await db.select().from(schema.productFeeds).where(eq(schema.productFeeds.id, feedId));
  if (!feed) return; // feed was deleted

  const startedAt = new Date();
  const [run] = await db.insert(schema.feedSyncRuns).values({ feedId, startedAt }).returning({ id: schema.feedSyncRuns.id });
  const errors: { row?: number; message: string }[] = [];

  try {
    const text = await readFeedSource(feed);
    const table = parseFeed(text, detectType(text, feed.sourceType));
    if (table.rows.length === 0) throw new Error("The feed has no product rows");

    // Map + de-duplicate (last row with a SKU wins).
    const bySku = new Map<string, MappedProduct>();
    table.rows.forEach((row, i) => {
      const r = mapRow(row, feed.fieldMapping);
      if ("error" in r) {
        if (errors.length < MAX_ERRORS) errors.push({ row: i + 2, message: r.error }); // +2: header line, 1-based
      } else {
        bySku.set(r.sku, r);
      }
    });
    if (bySku.size === 0) throw new Error("No row could be imported. Check the column mapping.");

    const existing = new Set(
      (await db.select({ sku: p.sku }).from(p).where(eq(p.feedId, feedId))).map((r) => r.sku),
    );
    const products = [...bySku.values()];
    let added = 0;
    const now = new Date();

    for (let i = 0; i < products.length; i += BATCH) {
      const chunk = products.slice(i, i + BATCH);
      added += chunk.filter((x) => !existing.has(x.sku)).length;
      await db
        .insert(p)
        .values(chunk.map((x) => ({ ...x, workspaceId: feed.workspaceId, feedId, active: true, lastSeenAt: now })))
        .onConflictDoUpdate({
          target: [p.feedId, p.sku],
          set: {
            title: sql`excluded.title`,
            description: sql`excluded.description`,
            brand: sql`excluded.brand`,
            category: sql`excluded.category`,
            price: sql`excluded.price`,
            salePrice: sql`excluded.sale_price`,
            url: sql`excluded.url`,
            images: sql`excluded.images`,
            availability: sql`excluded.availability`,
            gtin: sql`excluded.gtin`,
            active: true,
            lastSeenAt: now,
            updatedAt: now,
          },
        });
    }

    const deactivated = await db
      .update(p)
      .set({ active: false })
      .where(and(eq(p.feedId, feedId), eq(p.active, true), or(lt(p.lastSeenAt, now), sql`${p.lastSeenAt} IS NULL`)))
      .returning({ id: p.id });

    await db.transaction(async (tx) => {
      await tx
        .update(schema.feedSyncRuns)
        .set({
          status: "ok",
          added,
          updated: products.length - added,
          deactivated: deactivated.length,
          errors,
          finishedAt: new Date(),
        })
        .where(eq(schema.feedSyncRuns.id, run.id));
      await tx.update(schema.productFeeds).set({ lastSyncedAt: new Date(), lastError: null }).where(eq(schema.productFeeds.id, feedId));
    });
    console.log(`[feed] ${feed.name}: ${products.length} products (+${added}, -${deactivated.length}), ${errors.length} row errors`);
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await db.transaction(async (tx) => {
      await tx
        .update(schema.feedSyncRuns)
        .set({ status: "failed", errors: [...errors, { message }], finishedAt: new Date() })
        .where(eq(schema.feedSyncRuns.id, run.id));
      await tx.update(schema.productFeeds).set({ lastError: message, lastSyncedAt: new Date() }).where(eq(schema.productFeeds.id, feedId));
    });
    throw err; // the queue retries with backoff
  }
}

/** Called every minute by cron: queue a sync for URL feeds whose interval has passed. */
export async function enqueueDueFeedSyncs(): Promise<void> {
  const now = Date.now();
  const feeds = await db
    .select({
      id: schema.productFeeds.id,
      lastSyncedAt: schema.productFeeds.lastSyncedAt,
      interval: schema.productFeeds.syncIntervalMinutes,
    })
    .from(schema.productFeeds)
    .where(isNotNull(schema.productFeeds.sourceUrl));

  const due = feeds.filter((f) => !f.lastSyncedAt || f.lastSyncedAt.getTime() + f.interval * 60_000 <= now);
  if (due.length === 0) return;

  const pending = new Set(
    (
      await db
        .select({ feedId: sql<string>`${schema.jobs.payload}->>'feedId'` })
        .from(schema.jobs)
        .where(and(eq(schema.jobs.type, "feed.sync"), inArray(schema.jobs.status, ["queued", "running"])))
    ).map((j) => j.feedId),
  );
  for (const f of due) if (!pending.has(f.id)) await enqueueJob("feed.sync", { feedId: f.id });
}
