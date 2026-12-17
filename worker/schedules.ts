import { and, eq, inArray, isNotNull, lte, ne } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { planOf, usageOf, workspacePlanById } from "@/server/services/plan";
import { publishSnapshot } from "@/server/services/publications";

const p = schema.publications;

/**
 * Called every minute by cron: applies scheduled status changes set via
 * POST /publications/:id/status with `at`.
 *  - publish_at   <= now -> live (publishing the draft first if it was never published)
 *  - unpublish_at <= now -> draft
 */
export async function applyScheduledStatuses(): Promise<void> {
  const now = new Date();

  const dueLive = await db
    .select()
    .from(p)
    .where(and(isNotNull(p.publishAt), lte(p.publishAt, now), ne(p.status, "live"), eq(p.processingStatus, "ready")));
  for (const pub of dueLive) {
    // The plan's live limit applies to scheduled publishing too: wait until there is room.
    const ws = await workspacePlanById(pub.workspaceId);
    const max = planOf(ws).limits.livePublications;
    if (pub.status !== "unlisted" && max != null && (await usageOf(ws.id, "livePublications")) >= max) {
      console.log(`[schedule] ${pub.id} waits: the plan's ${max} live publications are in use`);
      continue;
    }
    if (!pub.publishedSnapshotId) await publishSnapshot(pub, pub.createdBy);
    await db.update(p).set({ status: "live", publishAt: null, archivedAt: null }).where(eq(p.id, pub.id));
    console.log(`[schedule] ${pub.id} is now live`);
  }

  const dueOffline = await db
    .update(p)
    .set({ status: "draft", unpublishAt: null })
    .where(and(isNotNull(p.unpublishAt), lte(p.unpublishAt, now), inArray(p.status, ["live", "unlisted"])))
    .returning({ id: p.id });
  dueOffline.forEach((r) => console.log(`[schedule] ${r.id} is back to draft`));
}
