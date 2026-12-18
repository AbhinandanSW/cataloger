import { db } from "@/server/db/client";
import { p } from "@/server/services/publications";
import {
    change_status_body,
} from "@/types/api";
import { is_public_status } from "@/types/enums";
import { eq } from "drizzle-orm";
import { acting_user_id } from "@/server/auth/api_keys";
import { bad_request, json, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_feature, require_room_to_go_live } from "@/server/services/plan";
import { publish_snapshot, require_publication, to_detail } from "@/server/services/publications";

/**
 * POST /publications/:id/status — Draft / unlisted / live / archived, now or scheduled.
 * Going unlisted or live for the first time publishes the current draft automatically.
 * Scheduled changes are applied by the worker (worker/schedules.ts).
 */
export async function change_publication_status({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  const body = await parse_body(req, change_status_body);

  if (body.at === null) {
    // Cancel a scheduled change.
    if (body.status !== "live" && body.status !== "draft") throw bad_request("Only going live or back to draft can be scheduled");
    const [updated] = await db
      .update(p)
      .set(body.status === "live" ? { publishAt: null } : { unpublishAt: null })
      .where(eq(p.id, pub.id))
      .returning();
    return json(await to_detail(updated, workspace.slug));
  }
  if (body.at) {
    require_feature(workspace, "scheduling");
    const at = new Date(body.at);
    if (at.getTime() <= Date.now()) throw bad_request("Scheduled time must be in the future");
    if (body.status !== "live" && body.status !== "draft") throw bad_request("Only going live or back to draft can be scheduled");
    const [updated] = await db
      .update(p)
      .set(body.status === "live" ? { publishAt: at } : { unpublishAt: at })
      .where(eq(p.id, pub.id))
      .returning();
    return json(await to_detail(updated, workspace.slug));
  }

  if (is_public_status(body.status)) await require_room_to_go_live(workspace, pub);
  let current = pub;
  if (is_public_status(body.status) && !pub.publishedSnapshotId) {
    current = (await publish_snapshot(pub, await acting_user_id(user, workspace))).pub; // throws 409 while still converting
  }
  const [updated] = await db
    .update(p)
    .set({
      status: body.status,
      archivedAt: body.status === "archived" ? new Date() : null,
      ...(body.status === "live" ? { publishAt: null } : {}),
      ...(body.status === "draft" ? { unpublishAt: null } : {}),
    })
    .where(eq(p.id, current.id))
    .returning();
  return json(await to_detail(updated, workspace.slug));
}
