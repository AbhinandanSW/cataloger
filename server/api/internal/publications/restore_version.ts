import { atomic, db, schema } from "@/server/db/client";
import { pageRefStatements } from "@/server/services/product_refs";
import { p } from "@/server/services/publications";
import { EMPTY_OVERLAYS } from "@/types/overlay";
import { and, eq, gt, sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { conflict, json, notFound, parseParams } from "@/server/http/responses";
import type { AuthedContext } from "@/server/http/router";
import { requirePublication, toDetail, type SnapshotData } from "@/server/services/publications";

/**
 * POST /publications/:id/versions/:version/restore — Copy a published version's hotspots and
 * table of contents back into the draft (the pages themselves stay as they are now).
 */
export async function restore_publication_version({ user, params }: AuthedContext): Promise<Response> {
  const { pub, workspace } = await requirePublication(user.id, params.id, "editor");
  const { version } = parseParams(params, z.object({ version: z.coerce.number().int().min(1) }));
  if (pub.processingStatus !== "ready") throw conflict("Wait until the PDF has finished converting.");
  const [snap] = await db
    .select()
    .from(schema.publicationSnapshots)
    .where(and(eq(schema.publicationSnapshots.publicationId, pub.id), eq(schema.publicationSnapshots.version, version)));
  if (!snap) throw notFound("Version");
  const data = snap.data as SnapshotData;
  const byNumber = new Map(data.pages.map((pg) => [pg.pageNumber, pg.overlays]));
  const pagesTable = schema.publicationPages;

  const rows = await db
    .select({ id: pagesTable.id, pageNumber: pagesTable.pageNumber })
    .from(pagesTable)
    .where(and(eq(pagesTable.publicationId, pub.id), gt(pagesTable.pageNumber, 0)));
  const statements: SQLWrapper[] = [];
  for (const r of rows) {
    const overlays = byNumber.get(r.pageNumber) ?? EMPTY_OVERLAYS;
    // Page jumps beyond the current page count would not validate: clamp them.
    const items = overlays.items.map((h) =>
      h.action.type === "page" ? { ...h, action: { ...h.action, page: Math.min(h.action.page, rows.length) } } : h,
    );
    const restored = { ...overlays, items };
    statements.push(
      db
        .update(pagesTable)
        .set({ overlays: restored, overlaysVersion: sql`${pagesTable.overlaysVersion} + 1`, updatedBy: user.id })
        .where(eq(pagesTable.id, r.id)),
      ...pageRefStatements(pub.id, r.pageNumber, restored),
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
  return json(await toDetail(updated, workspace.slug));
}
