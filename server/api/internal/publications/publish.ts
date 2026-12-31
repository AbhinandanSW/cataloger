import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { publish_snapshot, require_publication, to_detail } from "@/server/services/publications";

/** POST /publications/:id/publish — Freeze draft hotspots into a new snapshot. */
export async function publish_publication({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  const { pub: updated } = await publish_snapshot(pub, user.id);
  return json(await to_detail(updated, workspace.slug));
}
