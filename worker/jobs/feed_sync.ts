import { and, eq, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { enqueue_job } from "@/server/services/jobs";
import { JOB_PRIORITY } from "@/types/enums";
import { detect_type, map_row, parse_feed, read_feed_source, type MappedProduct } from "@/server/services/feed_parser";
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
export async function sync_feed(job: ClaimedJob): Promise<void> {
  const feed_id = String(job.payload.feedId);
  const [feed] = await db.select().from(schema.product_feeds).where(eq(schema.product_feeds.id, feed_id));
  if (!feed) return; // feed was deleted

  const started_at = new Date();
  const [run] = await db.insert(schema.feed_sync_runs).values({ feedId: feed_id, startedAt: started_at }).returning({ id: schema.feed_sync_runs.id });
  const errors: { row?: number; message: string }[] = [];

  try {
    const text = await read_feed_source(feed);
    const table = parse_feed(text, detect_type(text, feed.sourceType));
    if (table.rows.length === 0) throw new Error("The feed has no product rows");

    // Map + de-duplicate (last row with a SKU wins).
    const by_sku = new Map<string, MappedProduct>();
    table.rows.forEach((row, i) => {
      const r = map_row(row, feed.fieldMapping);
      if ("error" in r) {
        if (errors.length < MAX_ERRORS) errors.push({ row: i + 2, message: r.error }); // +2: header line, 1-based
      } else {
        by_sku.set(r.sku, r);
      }
    });
    if (by_sku.size === 0) throw new Error("No row could be imported. Check the column mapping.");

    const existing = new Set(
      (await db.select({ sku: p.sku }).from(p).where(eq(p.feedId, feed_id))).map((r) => r.sku),
    );
    const products = [...by_sku.values()];
    let added = 0;
    const now = new Date();

    for (let i = 0; i < products.length; i += BATCH) {
      const chunk = products.slice(i, i + BATCH);
      added += chunk.filter((x) => !existing.has(x.sku)).length;
      await db
        .insert(p)
        .values(chunk.map((x) => ({ ...x, workspaceId: feed.workspaceId, feedId: feed_id, active: true, lastSeenAt: now })))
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
      .where(and(eq(p.feedId, feed_id), eq(p.active, true), or(lt(p.lastSeenAt, now), sql`${p.lastSeenAt} IS NULL`)))
      .returning({ id: p.id });

    await db.transaction(async (tx) => {
      await tx
        .update(schema.feed_sync_runs)
        .set({
          status: "ok",
          added,
          updated: products.length - added,
          deactivated: deactivated.length,
          errors,
          finishedAt: new Date(),
        })
        .where(eq(schema.feed_sync_runs.id, run.id));
      await tx.update(schema.product_feeds).set({ lastSyncedAt: new Date(), lastError: null }).where(eq(schema.product_feeds.id, feed_id));
    });
    console.log(`[feed] ${feed.name}: ${products.length} products (+${added}, -${deactivated.length}), ${errors.length} row errors`);
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await db.transaction(async (tx) => {
      await tx
        .update(schema.feed_sync_runs)
        .set({ status: "failed", errors: [...errors, { message }], finishedAt: new Date() })
        .where(eq(schema.feed_sync_runs.id, run.id));
      await tx.update(schema.product_feeds).set({ lastError: message, lastSyncedAt: new Date() }).where(eq(schema.product_feeds.id, feed_id));
    });
    throw err; // the queue retries with backoff
  }
}

/** Called every minute by cron: queue a sync for URL feeds whose interval has passed. */
export async function enqueue_due_feed_syncs(): Promise<void> {
  const now = Date.now();
  const feeds = await db
    .select({
      id: schema.product_feeds.id,
      workspaceId: schema.product_feeds.workspaceId,
      lastSyncedAt: schema.product_feeds.lastSyncedAt,
      interval: schema.product_feeds.syncIntervalMinutes,
    })
    .from(schema.product_feeds)
    .where(isNotNull(schema.product_feeds.sourceUrl));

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
  // Timed syncs are background work: nobody is waiting, so they queue behind uploads.
  for (const f of due) {
    if (!pending.has(f.id)) await enqueue_job("feed.sync", { feedId: f.id }, { workspaceId: f.workspaceId, priority: JOB_PRIORITY.normal });
  }
}
