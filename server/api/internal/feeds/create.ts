import { db, schema } from "@/server/db/client";
import { assert_required_mapped, f, feed_file_key } from "@/server/services/feeds";
import { enqueue_job } from "@/server/services/jobs";
import { move_file } from "@/server/services/storage";
import { create_feed_body } from "@/types/api";
import { eq } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { to_feed_summaries } from "@/server/services/feeds";
import { require_feature, require_room } from "@/server/services/plan";
import { forget_upload, require_completed_upload, upload_data_key } from "@/server/services/uploads";

/** POST /workspaces/:ws/feeds — Connect a feed (admin+) and run its first sync. */
export async function create_feed({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "admin");
  require_feature(workspace, "products");
  await require_room(workspace, "feeds");
  const body = await parse_body(req, create_feed_body);
  assert_required_mapped(body.fieldMapping);

  const id = crypto.randomUUID();
  let file_key: string | null = null;
  if (body.uploadKey) {
    await require_completed_upload(body.uploadKey, user.id, "text/feed");
    file_key = feed_file_key(id);
    await move_file(upload_data_key(body.uploadKey), file_key);
    await forget_upload(body.uploadKey);
  }

  const [feed] = await db
    .insert(f)
    .values({
      id,
      workspaceId: workspace.id,
      name: body.name,
      sourceType: body.sourceType,
      sourceUrl: body.sourceUrl ?? null,
      fileKey: file_key,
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

  await enqueue_job("feed.sync", { feedId: id }, { workspaceId: workspace.id });
  const [summary] = await to_feed_summaries([feed]);
  return created(summary);
}
