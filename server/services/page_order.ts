import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { Hotspot, PageOverlays, TocEntry } from "@/types/overlay";
import { sku_refs } from "./product_refs";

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
export async function apply_page_order(publication_id: string, order: string[]) {
  const pages = schema.publication_pages;
  const [rows, [pub]] = await Promise.all([
    db
      .select({ id: pages.id, pageNumber: pages.pageNumber, overlays: pages.overlays, overlaysVersion: pages.overlaysVersion })
      .from(pages)
      .where(eq(pages.publicationId, publication_id)),
    db.select({ toc: schema.publications.toc }).from(schema.publications).where(eq(schema.publications.id, publication_id)),
  ]);
  const by_id = new Map(rows.map((r) => [r.id, r]));
  if (order.length === 0) throw new Error("A publication needs at least one page");
  if (new Set(order).size !== order.length || order.some((id) => !by_id.has(id))) throw new Error("Unknown or repeated page in the new order");

  // Old page number -> new page number (for pages that existed before).
  const new_number_by_id = new Map(order.map((id, i) => [id, i + 1]));
  const old_to_new = new Map<number, number>();
  for (const r of rows) {
    const n = new_number_by_id.get(r.id);
    if (n && r.pageNumber > 0) old_to_new.set(r.pageNumber, n);
  }
  const old_numbers = rows.filter((r) => r.pageNumber > 0).map((r) => r.pageNumber).sort((a, b) => a - b);
  const remap = (old: number): number => {
    const direct = old_to_new.get(old);
    if (direct) return direct;
    // Deleted: the next kept page after it, else the last kept page before it, else 1.
    const after = old_numbers.find((n) => n > old && old_to_new.has(n));
    if (after) return old_to_new.get(after)!;
    const before = [...old_numbers].reverse().find((n) => n < old && old_to_new.has(n));
    return before ? old_to_new.get(before)! : 1;
  };
  const remap_overlays = (o: PageOverlays): PageOverlays => ({
    ...o,
    items: o.items.map((h): Hotspot => (h.action.type === "page" ? { ...h, action: { ...h.action, page: remap(h.action.page) } } : h)),
  });

  const toc: TocEntry[] = (pub?.toc ?? []).map((e: TocEntry) => ({ ...e, page: Math.min(remap(e.page), order.length) }));

  const deleted = rows.filter((r) => !new_number_by_id.has(r.id));
  const final_overlays = new Map<string, PageOverlays>();
  order.forEach((id) => {
    const r = by_id.get(id)!;
    final_overlays.set(id, r.pageNumber > 0 ? remap_overlays(r.overlays) : r.overlays);
  });
  // Product refs are rebuilt from scratch for the whole publication.
  const refs = order.flatMap((id, i) => sku_refs(final_overlays.get(id)!).map((r) => ({ publicationId: publication_id, pageNumber: i + 1, ...r })));

  // A few set-based statements (not one per page), so 1,000 pages are quick on a remote database too.
  await db.transaction(async (tx) => {
    if (deleted.length) await tx.delete(pages).where(inArray(pages.id, deleted.map((r) => r.id)));
    // Two steps so the unique (publication, page_number) index never sees a duplicate:
    // first every kept page gets a temporary negative number, then the real one.
    for (let i = 0; i < order.length; i += 500) {
      const values = order.slice(i, i + 500).map(
        (id, j) => sql`(${id}, ${-(i + j + 1) - 2_000_000}::int, ${JSON.stringify(final_overlays.get(id))}::jsonb)`,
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
      .where(and(eq(pages.publicationId, publication_id), lt(pages.pageNumber, -2_000_000 + 1)));

    await tx.delete(schema.publication_product_refs).where(eq(schema.publication_product_refs.publicationId, publication_id));
    for (let i = 0; i < refs.length; i += 500) {
      await tx.insert(schema.publication_product_refs).values(refs.slice(i, i + 500)).onConflictDoNothing();
    }
    await tx
      .update(schema.publications)
      .set({ pageCount: order.length, toc, draftVersion: sql`${schema.publications.draftVersion} + 1` })
      .where(eq(schema.publications.id, publication_id));
  });
  return { pageCount: order.length, deleted: deleted.length };
}
