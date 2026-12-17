import { and, eq } from "drizzle-orm";
import { db, schema, type Executor } from "@/server/db/client";
import type { PageOverlays } from "@/types/overlay";

/** Product SKUs used by a page's hotspots (one row per hotspot + sku). */
export const skuRefs = (overlays: PageOverlays) =>
  overlays.items.flatMap((h) => (h.action.type === "product" ? h.action.skus.map((sku) => ({ hotspotId: h.id, sku })) : []));

/**
 * Replaces one page's rows in publication_product_refs. Pass the transaction (`tx`) that
 * also writes the page's overlays, so both change together. SERVER ONLY.
 */
export async function replacePageRefs(tx: Executor, publicationId: string, pageNumber: number, overlays: PageOverlays) {
  const refs = skuRefs(overlays);
  await tx
    .delete(schema.publicationProductRefs)
    .where(and(eq(schema.publicationProductRefs.publicationId, publicationId), eq(schema.publicationProductRefs.pageNumber, pageNumber)));
  if (refs.length) {
    await tx
      .insert(schema.publicationProductRefs)
      .values(refs.map((r) => ({ publicationId, pageNumber, ...r })))
      .onConflictDoNothing();
  }
}

/** The same as replacePageRefs, as statements for atomic([...]) (the delete, then the inserts). */
export function pageRefStatements(publicationId: string, pageNumber: number, overlays: PageOverlays) {
  const refs = skuRefs(overlays);
  return [
    db
      .delete(schema.publicationProductRefs)
      .where(and(eq(schema.publicationProductRefs.publicationId, publicationId), eq(schema.publicationProductRefs.pageNumber, pageNumber))),
    ...(refs.length
      ? [
          db
            .insert(schema.publicationProductRefs)
            .values(refs.map((r) => ({ publicationId, pageNumber, ...r })))
            .onConflictDoNothing(),
        ]
      : []),
  ];
}
