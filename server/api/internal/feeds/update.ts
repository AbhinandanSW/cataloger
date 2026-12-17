import { db } from "@/server/db/client";
import { assertRequiredMapped, f, feedFileKey } from "@/server/services/feeds";
import { enqueueJob } from "@/server/services/jobs";
import { moveFile } from "@/server/services/storage";
import { updateFeedBody } from "@/types/api";
import { eq } from "drizzle-orm";
import { json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireFeed, toFeedSummaries } from "@/server/services/feeds";
import { forgetUpload, requireCompletedUpload, uploadDataKey } from "@/server/services/uploads";

/** PATCH /feeds/:id — Edit mapping, URL, file or schedule (admin+). Re-syncs when the source or mapping changed. */
export async function update_feed({ req, user, params }: AuthedContext): Promise<Response> {
  const { feed } = await requireFeed(user.id, params.id, "admin");
  const body = await parseBody(req, updateFeedBody);
  if (body.fieldMapping) assertRequiredMapped(body.fieldMapping);

  let fileKey = feed.fileKey;
  if (body.uploadKey) {
    await requireCompletedUpload(body.uploadKey, user.id, "text/feed");
    fileKey = feedFileKey(feed.id);
    await moveFile(uploadDataKey(body.uploadKey), fileKey);
    await forgetUpload(body.uploadKey);
  }

  const { uploadKey, ...rest } = body;
  const [updated] = await db
    .update(f)
    .set({
      ...rest, // undefined fields are skipped
      ...(uploadKey ? { fileKey, sourceUrl: null } : {}),
      ...(rest.sourceUrl ? { fileKey: null } : {}),
      ...(rest.currency ? { currency: rest.currency.toUpperCase() } : {}),
    })
    .where(eq(f.id, feed.id))
    .returning();

  if (uploadKey || rest.sourceUrl || rest.fieldMapping || rest.sourceType) await enqueueJob("feed.sync", { feedId: feed.id });
  const [summary] = await toFeedSummaries([updated]);
  return json(summary);
}
