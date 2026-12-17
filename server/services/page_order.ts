import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { Hotspot, PageOverlays, TocEntry } from "@/types/overlay";
import { skuRefs } from "./product_refs";

/**
 * Puts a publication's pages in a new order in ONE transaction. SERVER ONLY.
 *
 * `order` lists page row ids in their new order. Rows that are not listed are deleted.
 * Rows with a negative page number are staged pages (just converted, see "insert pages")
 * and keep their own hotspots as they are.
 *
 * Everything that points at a page number follows the page:
 *  - page-jump hotspots (a jump to a deleted page goes to the next page that is kept),
 *  - the table of contents (entries for deleted pages move the same way),
 *  - product refs.
 * Every page's overlaysVersion is bumped so an open editor reloads instead of overwriting.
 */
export async function applyPageOrder(publicationId: string, order: string[]) {
  const pages = schema.publicationPages;
  const [rows, [pub]] = await Promise.all([
    db
      .select({ id: pages.id, pageNumber: pages.pageNumber, overlays: pages.overlays, overlaysVersion: pages.overlaysVersion })
      .from(pages)
      .where(eq(pages.publicationId, publicationId)),
    db.select({ toc: schema.publications.toc }).from(schema.publications).where(eq(schema.publications.id, publicationId)),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  if (order.length === 0) throw new Error("A publication needs at least one page");
  if (new Set(order).size !== order.length || order.some((id) => !byId.has(id))) throw new Error("Unknown or repeated page in the new order");

  // Old page number -> new page number (for pages that existed before).
  const newNumberById = new Map(order.map((id, i) => [id, i + 1]));
  const oldToNew = new Map<number, number>();
  for (const r of rows) {
    const n = newNumberById.get(r.id);
    if (n && r.pageNumber > 0) oldToNew.set(r.pageNumber, n);
  }
  const oldNumbers = rows.filter((r) => r.pageNumber > 0).map((r) => r.pageNumber).sort((a, b) => a - b);
  const remap = (old: number): number => {
    const direct = oldToNew.get(old);
    if (direct) return direct;
    // Deleted: the next kept page after it, else the last kept page before it, else 1.
    const after = oldNumbers.find((n) => n > old && oldToNew.has(n));
    if (after) return oldToNew.get(after)!;
    const before = [...oldNumbers].reverse().find((n) => n < old && oldToNew.has(n));
    return before ? oldToNew.get(before)! : 1;
  };
  const remapOverlays = (o: PageOverlays): PageOverlays => ({
    ...o,
    items: o.items.map((h): Hotspot => (h.action.type === "page" ? { ...h, action: { ...h.action, page: remap(h.action.page) } } : h)),
  });

  const toc: TocEntry[] = (pub?.toc ?? []).map((e: TocEntry) => ({ ...e, page: Math.min(remap(e.page), order.length) }));

  const deleted = rows.filter((r) => !newNumberById.has(r.id));
  const finalOverlays = new Map<string, PageOverlays>();
  order.forEach((id) => {
    const r = byId.get(id)!;
    finalOverlays.set(id, r.pageNumber > 0 ? remapOverlays(r.overlays) : r.overlays);
  });
  // Product refs are rebuilt from scratch for the whole publication.
  const refs = order.flatMap((id, i) => skuRefs(finalOverlays.get(id)!).map((r) => ({ publicationId, pageNumber: i + 1, ...r })));

  // A few set-based statements (not one per page), so 1,000 pages are quick on a remote database too.
  await db.transaction(async (tx) => {
    if (deleted.length) await tx.delete(pages).where(inArray(pages.id, deleted.map((r) => r.id)));
    // Two steps so the unique (publication, page_number) index never sees a duplicate:
    // first every kept page gets a temporary negative number, then the real one.
    for (let i = 0; i < order.length; i += 500) {
      const values = order.slice(i, i + 500).map(
        (id, j) => sql`(${id}, ${-(i + j + 1) - 2_000_000}::int, ${JSON.stringify(finalOverlays.get(id))}::jsonb)`,
      );
      await tx.execute(sql`
        UPDATE publication_pages AS p
           SET page_number = v.n, overlays = v.overlays, overlays_version = p.overlays_version + 1
          FROM (VALUES ${sql.join(values, sql`, `)}) AS v(id, n, overlays)
         WHERE p.id = v.id`);
    }
    await tx
      .update(pages)
      .set({ pageNumber: sql`-(${pages.pageNumber}) - 2000000` })
      .where(and(eq(pages.publicationId, publicationId), lt(pages.pageNumber, -2_000_000 + 1)));

    await tx.delete(schema.publicationProductRefs).where(eq(schema.publicationProductRefs.publicationId, publicationId));
    for (let i = 0; i < refs.length; i += 500) {
      await tx.insert(schema.publicationProductRefs).values(refs.slice(i, i + 500)).onConflictDoNothing();
    }
    await tx
      .update(schema.publications)
      .set({ pageCount: order.length, toc, draftVersion: sql`${schema.publications.draftVersion} + 1` })
      .where(eq(schema.publications.id, publicationId));
  });
  return { pageCount: order.length, deleted: deleted.length };
}
