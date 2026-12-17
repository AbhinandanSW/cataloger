import { actingUserId } from "@/server/auth/api_keys";
import { json } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { publishSnapshot, requirePublication, toDetail } from "@/server/services/publications";

/** POST /publications/:id/publish — Freeze draft hotspots into a new snapshot. */
export async function publish_publication({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const { pub: updated } = await publishSnapshot(pub, await actingUserId(user, workspace));
  return json(await toDetail(updated, workspace.slug));
}
