import { eq } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { catalogPreviewBody, createCatalogBody, rebuildCatalogBody, type CatalogPreview } from "@/types/api";
import { previewCatalogPage } from "@/server/services/catalog/build";
import { enqueueJob } from "@/server/services/jobs";
import { uniqueSlug } from "@/utils/slug";
import { requireWorkspaceRole } from "../_lib/auth";
import { assertFolderInWorkspace } from "../_lib/folders";
import { badRequest, conflict, created, json, parseBody } from "../_lib/http";
import { requireRoom } from "../_lib/plan";
import { requirePublication, toDetail, toSummary } from "../_lib/publications";
import { rateLimit } from "../_lib/rateLimit";
import type { AuthedContext } from "../_lib/router";
import { takenSlugs } from "../publications/handler";

/**
 * Create catalog: publications built from the product feed instead of an uploaded PDF.
 * The recipe is stored on the publication; the catalog.build job draws the PDF and the usual
 * conversion makes the pages (workers/catalogBuild.ts).
 */

const p = schema.publications;

/** POST /workspaces/:ws/catalogs — Create a catalog from a recipe and queue its build. */
export async function create({ req, user, params }: AuthedContext): Promise<Response> {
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

/** POST /workspaces/:ws/catalogs/preview — One page of a recipe as a picture, plus the page list. */
export async function preview({ req, user, params }: AuthedContext): Promise<Response> {
  const { workspace } = await requireWorkspaceRole(user.id, params.ws, "editor");
  const body = await parseBody(req, catalogPreviewBody);
  rateLimit(`catalog-preview:${user.id}`, 120, 60_000, "Previewing too fast. Wait a moment.");
  const r = await previewCatalogPage(workspace, body.recipe, body.page);
  const out: CatalogPreview = {
    pageCount: r.layout.pages.length,
    page: r.index,
    pages: r.layout.pages.map((pg) => ({ kind: pg.kind, label: pg.label })),
    counts: r.layout.counts,
    warnings: r.layout.warnings,
    image: `data:image/png;base64,${r.png.toString("base64")}`,
  };
  return json(out);
}

/** POST /publications/:id/rebuild — Build the catalog again (fresh products and prices), optionally with a new recipe. */
export async function rebuild({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  if (!pub.recipe) throw badRequest("This publication was made from a PDF, not built from the product feed.");
  if (pub.processingStatus === "queued" || pub.processingStatus === "processing") throw conflict("The catalog is being built already.");
  const body = await parseBody(req, rebuildCatalogBody);
  rateLimit(`catalog-build:${workspace.id}`, 30, 60 * 60_000, "Too many catalogs built in the last hour. Try again later.");

  const [row] = await db
    .update(p)
    .set({ processingStatus: "queued", processingProgress: 0, processingError: null, ...(body.recipe ? { recipe: body.recipe } : {}) })
    .where(eq(p.id, pub.id))
    .returning();
  await enqueueJob("catalog.build", { publicationId: pub.id, rebuild: true }, { maxAttempts: 2 });
  return json(await toDetail(row, workspace.slug));
}
