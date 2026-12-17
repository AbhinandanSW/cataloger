import { db, schema } from "@/server/db/client";
import { assertRequiredMapped, f, feedFileKey } from "@/server/services/feeds";
import { enqueueJob } from "@/server/services/jobs";
import { moveFile } from "@/server/services/storage";
import { createFeedBody } from "@/types/api";
import { eq } from "drizzle-orm";
import { requireWorkspaceRole } from "@/server/auth/session";
import { created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { toFeedSummaries } from "@/server/services/feeds";
import { requireFeature, requireRoom } from "@/server/services/plan";
import { forgetUpload, requireCompletedUpload, uploadDataKey } from "@/server/services/uploads";

/** POST /workspaces/:ws/feeds — Connect a feed (admin+) and run its first sync. */
export async function create_feed({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "admin");
  requireFeature(workspace, "products");
  await requireRoom(workspace, "feeds");
  const body = await parseBody(req, createFeedBody);
  assertRequiredMapped(body.fieldMapping);

  const id = crypto.randomUUID();
  let fileKey: string | null = null;
  if (body.uploadKey) {
    await requireCompletedUpload(body.uploadKey, user.id, "text/feed");
    fileKey = feedFileKey(id);
    await moveFile(uploadDataKey(body.uploadKey), fileKey);
    await forgetUpload(body.uploadKey);
  }

  const [feed] = await db
    .insert(f)
    .values({
      id,
      workspaceId: workspace.id,
      name: body.name,
      sourceType: body.sourceType,
      sourceUrl: body.sourceUrl ?? null,
      fileKey,
      fieldMapping: body.fieldMapping,
      currency: body.currency.toUpperCase(),
      syncIntervalMinutes: body.syncIntervalMinutes,
    })
    .returning();

  // The workspace's first feed becomes its default for product hotspots.
  if (!workspace.settings.productFeedId) {
    await db
      .update(schema.workspaces)
      .set({ settings: { ...workspace.settings, productFeedId: id } })
      .where(eq(schema.workspaces.id, workspace.id));
  }

  await enqueueJob("feed.sync", { feedId: id });
  const [summary] = await toFeedSummaries([feed]);
  return created(summary);
}
