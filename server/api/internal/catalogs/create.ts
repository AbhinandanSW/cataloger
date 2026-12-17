import { db } from "@/server/db/client";
import { p } from "@/server/services/catalogs";
import { enqueueJob } from "@/server/services/jobs";
import { createCatalogBody } from "@/types/api";
import { uniqueSlug } from "@/common/slug";
import { requireWorkspaceRole } from "@/server/auth/session";
import { rateLimit } from "@/server/http/rate_limit";
import { created, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { takenSlugs } from "@/server/services/publications";
import { assertFolderInWorkspace } from "@/server/services/folders";
import { requireRoom } from "@/server/services/plan";
import { toSummary } from "@/server/services/publications";

/** POST /workspaces/:ws/catalogs — Create a catalog from a recipe and queue its build. */
export async function create_catalog({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "editor");
  const body = await parseBody(req, createCatalogBody);
  if (body.folderId) await assertFolderInWorkspace(body.folderId, workspace.id);
  await requireRoom(workspace, "storageMb", 1);
  rateLimit(`catalog-build:${workspace.id}`, 30, 60 * 60_000, "Too many catalogs built in the last hour. Try again later.");

  const slug = await uniqueSlug(body.name, takenSlugs(workspace.id));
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
  await enqueueJob("catalog.build", { publicationId: pub.id }, { maxAttempts: 2 });
  return created(toSummary(pub, null));
}
