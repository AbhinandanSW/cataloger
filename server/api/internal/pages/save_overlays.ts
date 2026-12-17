import { db, schema } from "@/server/db/client";
import { pageParams } from "@/server/services/pages";
import { replacePageRefs } from "@/server/services/product_refs";
import { saveOverlaysBody } from "@/types/api";
import { and, eq, sql } from "drizzle-orm";
import { badRequest, conflict, json, notFound, parseBody, parseParams } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { hasFeature, requireFeature } from "@/server/services/plan";
import { requirePublication } from "@/server/services/publications";

/**
 * PUT /publications/:id/pages/:n/overlays — Autosave one page's overlays.
 * Optimistic concurrency: `version` must equal the stored overlays_version, otherwise
 * 409 with the current overlays so the editor can reload that page instead of overwriting.
 */
export async function save_page_overlays({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const { n: pageNumber } = parseParams(params, pageParams);
  const body = await parseBody(req, saveOverlaysBody);
  if (!hasFeature(workspace, "products") && body.overlays.items.some((h) => h.action.type === "product")) {
    requireFeature(workspace, "products"); // throws with the plan's message
  }

  const ids = new Set<string>();
  for (const h of body.overlays.items) {
    if (ids.has(h.id)) throw badRequest(`Duplicate hotspot id "${h.id}"`);
    ids.add(h.id);
    if (h.action.type === "page" && h.action.page > pub.pageCount) {
      throw badRequest(`Hotspot "${h.label ?? h.id}" jumps to page ${h.action.page}, but there are ${pub.pageCount} pages`);
    }
  }

  const [page] = await db
    .select({
      id: schema.publicationPages.id,
      overlays: schema.publicationPages.overlays,
      overlaysVersion: schema.publicationPages.overlaysVersion,
    })
    .from(schema.publicationPages)
    .where(and(eq(schema.publicationPages.publicationId, pub.id), eq(schema.publicationPages.pageNumber, pageNumber)));
  if (!page) throw notFound("Page");
  if (page.overlaysVersion !== body.version) {
    throw conflict("This page was changed somewhere else. Reload it to see the latest hotspots.", {
      overlays: page.overlays,
      version: page.overlaysVersion,
    });
  }

  const nextVersion = page.overlaysVersion + 1;
  const saved = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(schema.publicationPages)
      .set({ overlays: body.overlays, overlaysVersion: nextVersion, updatedBy: user.id })
      .where(and(eq(schema.publicationPages.id, page.id), eq(schema.publicationPages.overlaysVersion, body.version)))
      .returning({ id: schema.publicationPages.id });
    if (!row) return false; // saved somewhere else between our read and this write
    await tx
      .update(schema.publications)
      .set({ draftVersion: sql`${schema.publications.draftVersion} + 1` })
      .where(eq(schema.publications.id, pub.id));
    await replacePageRefs(tx, pub.id, pageNumber, body.overlays);
    return true;
  });
  if (!saved) throw conflict("This page was changed somewhere else. Reload it to see the latest hotspots.");

  return json({ pageNumber, overlaysVersion: nextVersion });
}
