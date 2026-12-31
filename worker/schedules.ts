import { and, eq, inArray, isNotNull, lte } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { publish_snapshot } from "@/server/services/publications";

const p = schema.publications;

/**
 * Called every minute by cron: applies scheduled status changes set via
 * POST /publications/:id/status with `at`.
 *  - publish_at   <= now -> live (publishing the draft first if it was never published)
 *  - unpublish_at <= now -> draft
 * Each change repeats its conditions in the UPDATE, so a schedule that was cancelled, or a
 * publication archived, while this runs is left alone.
 */
export async function apply_scheduled_statuses(): Promise<void> {
  const now = new Date();
  const due = and(isNotNull(p.publishAt), lte(p.publishAt, now), inArray(p.status, ["draft", "unlisted"]), eq(p.processingStatus, "ready"));

  for (const pub of await db.select().from(p).where(due)) {
    if (!pub.publishedSnapshotId) await publish_snapshot(pub, pub.createdBy);
    const [live] = await db.update(p).set({ status: "live", publishAt: null }).where(and(eq(p.id, pub.id), due)).returning({ id: p.id });
    if (live) console.log(`[schedule] ${pub.id} is now live`);
  }

  const due_offline = await db
    .update(p)
    .set({ status: "draft", unpublishAt: null })
    .where(and(isNotNull(p.unpublishAt), lte(p.unpublishAt, now), inArray(p.status, ["live", "unlisted"])))
    .returning({ id: p.id });
  due_offline.forEach((r) => console.log(`[schedule] ${r.id} is back to draft`));
}
