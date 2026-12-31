import { atomic, db, schema } from "@/server/db/client";
import { page_ref_statements } from "@/server/services/product_refs";
import { p } from "@/server/services/publications";
import { EMPTY_OVERLAYS } from "@/types/overlay";
import { and, eq, gt, sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { conflict, json, not_found, parse_params } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { require_publication, to_detail } from "@/server/services/publications";
import type { SnapshotData } from "@/server/services/snapshots";

/**
 * POST /publications/:id/versions/:version/restore — Copy a published version's hotspots and
 * table of contents back into the draft (the pages themselves stay as they are now).
 */
export async function restore_publication_version({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await require_publication(user.id, params.id, "editor");
  const { version } = parse_params(params, z.object({ version: z.coerce.number().int().min(1) }));
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  const [snap] = await db
    .select()
    .from(schema.publication_snapshots)
    .where(and(eq(schema.publication_snapshots.publicationId, pub.id), eq(schema.publication_snapshots.version, version)));
  if (!snap) throw not_found("Version");
  const data = snap.data as SnapshotData;
  const by_number = new Map(data.pages.map((pg) => [pg.pageNumber, pg.overlays]));
  const pages_table = schema.publication_pages;

  const rows = await db
    .select({ id: pages_table.id, pageNumber: pages_table.pageNumber })
    .from(pages_table)
    .where(and(eq(pages_table.publicationId, pub.id), gt(pages_table.pageNumber, 0)));
  const statements: SQLWrapper[] = [];
  for (const r of rows) {
    const overlays = by_number.get(r.pageNumber) ?? EMPTY_OVERLAYS;
    // Page jumps beyond the current page count would not validate: clamp them.
    const items = overlays.items.map((h) =>
      h.action.type === "page" ? { ...h, action: { ...h.action, page: Math.min(h.action.page, rows.length) } } : h,
    );
    const restored = { ...overlays, items };
    statements.push(
      db
        .update(pages_table)
        .set({ overlays: restored, overlaysVersion: sql`${pages_table.overlaysVersion} + 1`, updatedBy: user.id })
        .where(eq(pages_table.id, r.id)),
      ...page_ref_statements(pub.id, r.pageNumber, restored),
    );
  }
  statements.push(
    db
      .update(p)
      .set({ toc: (data.toc ?? []).filter((e) => e.page <= rows.length), draftVersion: sql`${p.draftVersion} + 1` })
      .where(eq(p.id, pub.id)),
  );
  await atomic(statements);
  const [updated] = await db.select().from(p).where(eq(p.id, pub.id));
  return json(await to_detail(updated, workspace.slug));
}
