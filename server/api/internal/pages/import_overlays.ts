import { db, schema } from "@/server/db/client";
import { replace_page_refs } from "@/server/services/product_refs";
import { import_overlays_body } from "@/types/api";
import type { PageOverlays } from "@/types/overlay";
import { eq, sql } from "drizzle-orm";
import { bad_request, json, not_found, parse_body } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { load_draft_pages, require_publication } from "@/server/services/publications";

/**
 * POST /publications/:id/overlays/import — Copy hotspots from another publication in the same
 * workspace onto the same page numbers. mode "append" keeps this publication's hotspots,
 * "replace" swaps them.
 */
export async function import_overlays({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub } = await require_publication(user.id, params.id, "editor");
  const body = await parse_body(req, import_overlays_body);
  const { pub: from } = await require_publication(user.id, body.fromPublicationId, "viewer");
  if (from.workspaceId !== pub.workspaceId) throw not_found("Publication");
  if (from.id === pub.id) throw bad_request("Pick another publication");

  const [target, source] = await Promise.all([load_draft_pages(pub.id), load_draft_pages(from.id)]);
  const source_by_number = new Map(source.map((r) => [r.pageNumber, r.overlays]));
  const changes: { id: string; pageNumber: number; version: number; overlays: PageOverlays }[] = [];
  let copied = 0;
  for (const page of target) {
    const incoming = source_by_number.get(page.pageNumber);
    if (!incoming?.items.length) continue;
    const base = body.mode === "replace" ? [] : page.overlays.items;
    const ids = new Set(base.map((h) => h.id));
    const items = [
      ...base,
      ...incoming.items
        .filter((h) => h.action.type !== "page" || h.action.page <= target.length)
        .map((h) => ({ ...h, id: ids.has(h.id) ? `${h.id}_${crypto.randomUUID().slice(0, 6)}` : h.id })),
    ];
    copied += items.length - base.length;
    const overlays = { schemaVersion: 1 as const, items };
    changes.push({ id: page.id, pageNumber: page.pageNumber, version: page.overlaysVersion + 1, overlays });
  }
  if (changes.length) {
    await db.transaction(async (tx) => {
      for (const c of changes) {
        await tx
          .update(schema.publication_pages)
          .set({ overlays: c.overlays, overlaysVersion: c.version, updatedBy: user.id })
          .where(eq(schema.publication_pages.id, c.id));
        await replace_page_refs(tx, pub.id, c.pageNumber, c.overlays);
      }
      await tx
        .update(schema.publications)
        .set({ draftVersion: sql`${schema.publications.draftVersion} + 1` })
        .where(eq(schema.publications.id, pub.id));
    });
  }
  return json({ copied });
}
