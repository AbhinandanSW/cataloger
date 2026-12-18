import { db, schema } from "@/server/db/client";
import { f } from "@/server/services/feeds";
import { delete_prefix } from "@/server/services/storage";
import { eq } from "drizzle-orm";
import { no_content } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feed } from "@/server/services/feeds";

/** DELETE /feeds/:id — Disconnect a feed and delete its products (admin+). */
export async function delete_feed({ user, params }: AuthedContext): Promise<Response> {
  const { feed, workspace } = await require_feed(user.id, params.id, "admin");
  await db.delete(f).where(eq(f.id, feed.id)); // products + runs cascade
  if (workspace.settings.productFeedId === feed.id) {
    const { productFeedId: _drop, ...settings } = workspace.settings;
    void _drop;
    await db.update(schema.workspaces).set({ settings }).where(eq(schema.workspaces.id, workspace.id));
  }
  await delete_prefix(`feeds/${feed.id}`);
  return no_content();
}
