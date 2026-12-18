import { db } from "@/server/db/client";
import { f } from "@/server/services/feeds";
import { asc, eq } from "drizzle-orm";
import { require_workspace_role } from "@/server/auth/session";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { to_feed_summaries } from "@/server/services/feeds";

/** GET /workspaces/:ws/feeds — Feeds with last sync status. */
export async function list_feeds({ user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "viewer");
  const feeds = await db.select().from(f).where(eq(f.workspaceId, workspace.id)).orderBy(asc(f.name));
  return json(await to_feed_summaries(feeds));
}
