import { and, eq } from "drizzle-orm";
import { db, schema, type Executor } from "@/server/db/client";
import type { PageOverlays } from "@/types/overlay";

/** Product SKUs used by a page's hotspots (one row per hotspot + sku). */
export const sku_refs = (overlays: PageOverlays) =>
  overlays.items.flatMap((h) => (h.action.type === "product" ? h.action.skus.map((sku) => ({ hotspotId: h.id, sku })) : []));

/**
 * Replaces one page's rows in publication_product_refs. Pass the transaction (`tx`) that
 * also writes the page's overlays, so both change together. SERVER ONLY.
 */
export async function replace_page_refs(tx: Executor, publication_id: string, page_number: number, overlays: PageOverlays) {
  const refs = sku_refs(overlays);
  await tx
    .delete(schema.publication_product_refs)
    .where(and(eq(schema.publication_product_refs.publicationId, publication_id), eq(schema.publication_product_refs.pageNumber, page_number)));
  if (refs.length) {
    await tx
      .insert(schema.publication_product_refs)
      .values(refs.map((r) => ({ publicationId: publication_id, pageNumber: page_number, ...r })))
      .onConflictDoNothing();
  }
}

/** The same as replacePageRefs, as statements for atomic([...]) (the delete, then the inserts). */
export function page_ref_statements(publication_id: string, page_number: number, overlays: PageOverlays) {
  const refs = sku_refs(overlays);
  return [
    db
      .delete(schema.publication_product_refs)
      .where(and(eq(schema.publication_product_refs.publicationId, publication_id), eq(schema.publication_product_refs.pageNumber, page_number))),
    ...(refs.length
      ? [
          db
            .insert(schema.publication_product_refs)
            .values(refs.map((r) => ({ publicationId: publication_id, pageNumber: page_number, ...r })))
            .onConflictDoNothing(),
        ]
      : []),
  ];
}
