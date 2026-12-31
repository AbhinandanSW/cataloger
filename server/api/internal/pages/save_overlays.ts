import { db, schema } from "@/server/db/client";
import { asset_ids_in, viewer_assets } from "@/server/services/assets";
import { page_params } from "@/server/services/pages";
import { replace_page_refs } from "@/server/services/product_refs";
import { save_overlays_body } from "@/types/api";
import { and, eq, sql } from "drizzle-orm";
import { bad_request, conflict, json, not_found, parse_body, parse_params } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication } from "@/server/services/publications";

/**
 * PUT /publications/:id/pages/:n/overlays — Autosave one page's overlays.
 * Optimistic concurrency: `version` must equal the stored overlays_version, otherwise
 * 409 with the current overlays so the editor can reload that page instead of overwriting.
 */
export async function save_page_overlays({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "editor");
  const { n: page_number } = parse_params(params, page_params);
  const body = await parse_body(req, save_overlays_body);

  const assets = asset_ids_in([{ overlays: body.overlays }]);
  if (Object.keys(await viewer_assets(pub.workspaceId, assets)).length !== assets.length) throw bad_request("An image or video is no longer in the media library. Pick another one.");

  const ids = new Set<string>();
  for (const h of body.overlays.items) {
    if (ids.has(h.id)) throw bad_request(`Duplicate hotspot id "${h.id}"`);
    ids.add(h.id);
    if (h.action.type === "page" && h.action.page > pub.pageCount) {
      throw bad_request(`Hotspot "${h.label ?? h.id}" jumps to page ${h.action.page}, but there are ${pub.pageCount} pages`);
    }
  }

  const [page] = await db
    .select({
      id: schema.publication_pages.id,
      overlays: schema.publication_pages.overlays,
      overlaysVersion: schema.publication_pages.overlaysVersion,
    })
    .from(schema.publication_pages)
    .where(and(eq(schema.publication_pages.publicationId, pub.id), eq(schema.publication_pages.pageNumber, page_number)));
  if (!page) throw not_found("Page");
  if (page.overlaysVersion !== body.version) {
    throw conflict("This page was changed somewhere else. Reload it to see the latest hotspots.", {
      overlays: page.overlays,
      version: page.overlaysVersion,
    });
  }

  const next_version = page.overlaysVersion + 1;
  const saved = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(schema.publication_pages)
      .set({ overlays: body.overlays, overlaysVersion: next_version, updatedBy: user.id })
      .where(and(eq(schema.publication_pages.id, page.id), eq(schema.publication_pages.overlaysVersion, body.version)))
      .returning({ id: schema.publication_pages.id });
    if (!row) return false; // saved somewhere else between our read and this write
    await tx
      .update(schema.publications)
      .set({ draftVersion: sql`${schema.publications.draftVersion} + 1` })
      .where(eq(schema.publications.id, pub.id));
    await replace_page_refs(tx, pub.id, page_number, body.overlays);
    return true;
  });
  if (!saved) throw conflict("This page was changed somewhere else. Reload it to see the latest hotspots.");

  return json({ pageNumber: page_number, overlaysVersion: next_version });
}
