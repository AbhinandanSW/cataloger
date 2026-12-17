import { db } from "@/server/db/client";
import { p } from "@/server/services/publications";
import {
    changeStatusBody,
} from "@/types/api";
import { isPublicStatus } from "@/types/enums";
import { eq } from "drizzle-orm";
import { actingUserId } from "@/server/auth/api_keys";
import { badRequest, json, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requireFeature, requireRoomToGoLive } from "@/server/services/plan";
import { publishSnapshot, requirePublication, toDetail } from "@/server/services/publications";

/**
 * POST /publications/:id/status — Draft / unlisted / live / archived, now or scheduled.
 * Going unlisted or live for the first time publishes the current draft automatically.
 * Scheduled changes are applied by the worker (worker/schedules.ts).
 */
export async function change_publication_status({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, changeStatusBody);

  if (body.at === null) {
    // Cancel a scheduled change.
    if (body.status !== "live" && body.status !== "draft") throw badRequest("Only going live or back to draft can be scheduled");
    const [updated] = await db
      .update(p)
      .set(body.status === "live" ? { publishAt: null } : { unpublishAt: null })
      .where(eq(p.id, pub.id))
      .returning();
    return json(await toDetail(updated, workspace.slug));
  }
  if (body.at) {
    requireFeature(workspace, "scheduling");
    const at = new Date(body.at);
    if (at.getTime() <= Date.now()) throw badRequest("Scheduled time must be in the future");
    if (body.status !== "live" && body.status !== "draft") throw badRequest("Only going live or back to draft can be scheduled");
    const [updated] = await db
      .update(p)
      .set(body.status === "live" ? { publishAt: at } : { unpublishAt: at })
      .where(eq(p.id, pub.id))
      .returning();
    return json(await toDetail(updated, workspace.slug));
  }

  if (isPublicStatus(body.status)) await requireRoomToGoLive(workspace, pub);
  let current = pub;
  if (isPublicStatus(body.status) && !pub.publishedSnapshotId) {
    current = (await publishSnapshot(pub, await actingUserId(user, workspace))).pub; // throws 409 while still converting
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
  return json(await toDetail(updated, workspace.slug));
}
