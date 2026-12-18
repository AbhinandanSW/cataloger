import { db } from "@/server/db/client";
import { assert_required_mapped, f, feed_file_key } from "@/server/services/feeds";
import { enqueue_job } from "@/server/services/jobs";
import { move_file } from "@/server/services/storage";
import { update_feed_body } from "@/types/api";
import { eq } from "drizzle-orm";
import { json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feed, to_feed_summaries } from "@/server/services/feeds";
import { forget_upload, require_completed_upload, upload_data_key } from "@/server/services/uploads";

/** PATCH /feeds/:id — Edit mapping, URL, file or schedule (admin+). Re-syncs when the source or mapping changed. */
export async function update_feed({ req, user, params }: AuthedContext): Promise<Response> {
  const { feed } = await require_feed(user.id, params.id, "admin");
  const body = await parse_body(req, update_feed_body);
  if (body.fieldMapping) assert_required_mapped(body.fieldMapping);

  let file_key = feed.fileKey;
  if (body.uploadKey) {
    await require_completed_upload(body.uploadKey, user.id, "text/feed");
    file_key = feed_file_key(feed.id);
    await move_file(upload_data_key(body.uploadKey), file_key);
    await forget_upload(body.uploadKey);
  }

  const { uploadKey, ...rest } = body;
  const [updated] = await db
    .update(f)
    .set({
      ...rest, // undefined fields are skipped
      ...(uploadKey ? { fileKey: file_key, sourceUrl: null } : {}),
      ...(rest.sourceUrl ? { fileKey: null } : {}),
      ...(rest.currency ? { currency: rest.currency.toUpperCase() } : {}),
    })
    .where(eq(f.id, feed.id))
    .returning();

  if (uploadKey || rest.sourceUrl || rest.fieldMapping || rest.sourceType) await enqueue_job("feed.sync", { feedId: feed.id }, { workspaceId: feed.workspaceId });
  const [summary] = await to_feed_summaries([updated]);
  return json(summary);
}
