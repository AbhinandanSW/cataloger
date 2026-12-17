import { db, schema } from "@/server/db/client";
import { replacePageRefs } from "@/server/services/product_refs";
import { importOverlaysBody } from "@/types/api";
import type { PageOverlays } from "@/types/overlay";
import { eq, sql } from "drizzle-orm";
import { badRequest, json, notFound, parseBody } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { loadDraftPages, requirePublication } from "@/server/services/publications";

/**
 * POST /publications/:id/overlays/import — Copy hotspots from another publication in the same
 * workspace onto the same page numbers. mode "append" keeps this publication's hotspots,
 * "replace" swaps them.
 */
export async function import_overlays({ req, user, params }: AuthedContext): Promise<Response> {
  const { pub } = await requirePublication(user.id, params.id, "editor");
  const body = await parseBody(req, importOverlaysBody);
  const { pub: from } = await requirePublication(user.id, body.fromPublicationId, "viewer");
  if (from.workspaceId !== pub.workspaceId) throw notFound("Publication");
  if (from.id === pub.id) throw badRequest("Pick another publication");

  const [target, source] = await Promise.all([loadDraftPages(pub.id), loadDraftPages(from.id)]);
  const sourceByNumber = new Map(source.map((r) => [r.pageNumber, r.overlays]));
  const changes: { id: string; pageNumber: number; version: number; overlays: PageOverlays }[] = [];
  let copied = 0;
  for (const page of target) {
    const incoming = sourceByNumber.get(page.pageNumber);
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
          .update(schema.publicationPages)
          .set({ overlays: c.overlays, overlaysVersion: c.version, updatedBy: user.id })
          .where(eq(schema.publicationPages.id, c.id));
        await replacePageRefs(tx, pub.id, c.pageNumber, c.overlays);
      }
      await tx
        .update(schema.publications)
        .set({ draftVersion: sql`${schema.publications.draftVersion} + 1` })
        .where(eq(schema.publications.id, pub.id));
    });
  }
  return json({ copied });
}
