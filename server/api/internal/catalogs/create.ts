import { db } from "@/server/db/client";
import { p } from "@/server/services/catalogs";
import { enqueue_job } from "@/server/services/jobs";
import { create_catalog_body } from "@/types/api";
import { unique_slug } from "@/common/slug";
import { require_workspace_role } from "@/server/auth/session";
import { rate_limit } from "@/server/http/rate_limit";
import { created, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { taken_slugs } from "@/server/services/publications";
import { assert_folder_in_workspace } from "@/server/services/folders";
import { require_room } from "@/server/services/plan";
import { to_summary } from "@/server/services/publications";

/** POST /workspaces/:ws/catalogs — Create a catalog from a recipe and queue its build. */
export async function create_catalog({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await require_workspace_role(user.id, params.ws, "editor");
  const body = await parse_body(req, create_catalog_body);
  if (body.folderId) await assert_folder_in_workspace(body.folderId, workspace.id);
  await require_room(workspace, "storageMb", 1);
  await rate_limit(`catalog-build:${workspace.id}`, 30, 60 * 60_000, "Too many catalogs built in the last hour. Try again later.");

  const slug = await unique_slug(body.name, taken_slugs(workspace.id));
  const [pub] = await db
    .insert(p)
    .values({
      id: crypto.randomUUID(),
      workspaceId: workspace.id,
      folderId: body.folderId ?? null,
      createdBy: user.id,
      name: body.name,
      slug,
      layout: body.layout,
      recipe: body.recipe,
    })
    .returning();
  await enqueue_job("catalog.build", { publicationId: pub.id }, { maxAttempts: 2, workspaceId: workspace.id });
  return created(to_summary(pub, null));
}
