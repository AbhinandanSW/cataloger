import { and, eq, inArray, isNotNull, lte, ne } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { plan_of, usage_of, workspace_plan_by_id } from "@/server/services/plan";
import { publish_snapshot } from "@/server/services/publications";

const p = schema.publications;

/**
 * Called every minute by cron: applies scheduled status changes set via
 * POST /publications/:id/status with `at`.
 *  - publish_at   <= now -> live (publishing the draft first if it was never published)
 *  - unpublish_at <= now -> draft
 */
export async function apply_scheduled_statuses(): Promise<void> {
  const now = new Date();

  const due_live = await db
    .select()
    .from(p)
    .where(and(isNotNull(p.publishAt), lte(p.publishAt, now), ne(p.status, "live"), eq(p.processingStatus, "ready")));
  for (const pub of due_live) {
    // The plan's live limit applies to scheduled publishing too: wait until there is room.
    const ws = await workspace_plan_by_id(pub.workspaceId);
    const max = plan_of(ws).limits.livePublications;
    if (pub.status !== "unlisted" && max != null && (await usage_of(ws.id, "livePublications")) >= max) {
      console.log(`[schedule] ${pub.id} waits: the plan's ${max} live publications are in use`);
      continue;
    }
    if (!pub.publishedSnapshotId) await publish_snapshot(pub, pub.createdBy);
    await db.update(p).set({ status: "live", publishAt: null, archivedAt: null }).where(eq(p.id, pub.id));
    console.log(`[schedule] ${pub.id} is now live`);
  }

  const due_offline = await db
    .update(p)
    .set({ status: "draft", unpublishAt: null })
    .where(and(isNotNull(p.unpublishAt), lte(p.unpublishAt, now), inArray(p.status, ["live", "unlisted"])))
    .returning({ id: p.id });
  due_offline.forEach((r) => console.log(`[schedule] ${r.id} is back to draft`));
}
