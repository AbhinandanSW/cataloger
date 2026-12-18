import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { detect_hotspots_body, type DetectHotspotsResult } from "@/types/api";
import type { Hotspot } from "@/types/overlay";
import { get_file } from "@/server/services/storage";
import { replace_page_refs } from "@/server/services/product_refs";
import { build_product_index, merge_detected, type ProductIndex } from "./detect";
import { detect_for_output, read_page } from "@/worker/jobs/pdf/page";
import type { ClaimedJob } from "@/worker/queue";

/**
 * Reading what auto-hotspotting needs out of a mupdf page, and the
 * hotspots.detect job (run from the editor on an existing publication).
 */

type Mupdf = typeof import("mupdf");

export { read_page, safe_links, detect_for_output, type PageReading } from "@/worker/jobs/pdf/page";

/** Lookups over every active product in the workspace's feeds. */
export async function load_product_index(workspace_id: string): Promise<ProductIndex> {
  const rows = await db
    .select({ sku: schema.products.sku, title: schema.products.title, gtin: schema.products.gtin, url: schema.products.url })
    .from(schema.products)
    .where(and(eq(schema.products.workspaceId, workspace_id), eq(schema.products.active, true)));
  return build_product_index(rows);
}

/** Tally of what was added, by kind (ids look like auto_<kind>_…). */
export function count_added(items: Hotspot[]) {
  const added = { links: 0, urls: 0, products: 0, annotations: 0 };
  for (const h of items) {
    if (h.id.startsWith("auto_annot")) added.annotations++;
    else if (h.action.type === "product") added.products++;
    else if (h.id.startsWith("auto_url")) added.urls++;
    else added.links++;
  }
  return added;
}

/**
 * hotspots.detect — Payload: { publicationId, options: DetectOptions & { pages? } }
 * Adds detected hotspots to the draft; existing hotspots are kept as they are.
 */
export async function detect_hotspots(job: ClaimedJob): Promise<DetectHotspotsResult> {
  const publication_id = String(job.payload.publicationId);
  const opts = detect_hotspots_body.parse(job.payload.options ?? {});
  const result: DetectHotspotsResult = {
    pagesScanned: 0,
    pagesChanged: 0,
    pagesSkipped: 0,
    added: { links: 0, urls: 0, products: 0, annotations: 0 },
    catalogSize: 0,
  };

  const [pub] = await db
    .select({ id: schema.publications.id, workspaceId: schema.publications.workspaceId })
    .from(schema.publications)
    .where(eq(schema.publications.id, publication_id));
  if (!pub) return result;

  const products = opts.products ? await load_product_index(pub.workspaceId) : undefined;
  result.catalogSize = products?.size ?? 0;

  const pages = await db
    .select({
      id: schema.publication_pages.id,
      pageNumber: schema.publication_pages.pageNumber,
      sourceId: schema.publication_pages.sourceId,
      sourcePage: schema.publication_pages.sourcePage,
      split: schema.publication_pages.split,
      overlays: schema.publication_pages.overlays,
      overlaysVersion: schema.publication_pages.overlaysVersion,
    })
    .from(schema.publication_pages)
    .where(
      and(
        eq(schema.publication_pages.publicationId, pub.id),
        gt(schema.publication_pages.pageNumber, 0),
        opts.pages?.length ? inArray(schema.publication_pages.pageNumber, opts.pages) : undefined,
      ),
    )
    .orderBy(asc(schema.publication_pages.pageNumber));
  if (pages.length === 0) return result;

  const source_ids = [...new Set(pages.flatMap((p) => (p.sourceId ? [p.sourceId] : [])))];
  const sources = await db
    .select({ id: schema.publication_sources.id, fileKey: schema.publication_sources.fileKey })
    .from(schema.publication_sources)
    .where(inArray(schema.publication_sources.id, source_ids));

  const mupdf: Mupdf = await import("mupdf");
  for (const source of sources) {
    const doc = mupdf.Document.openDocument(await get_file(source.fileKey), "application/pdf");
    try {
      for (const p of pages.filter((x) => x.sourceId === source.id)) {
        if (p.sourcePage >= doc.countPages()) continue;
        const page = doc.loadPage(p.sourcePage);
        const reading = read_page(doc, page, opts.links);
        let detected: Hotspot[];
        try {
          detected = detect_for_output(reading, p.pageNumber, p.split, opts, products);
        } finally {
          reading.destroy();
          page.destroy();
        }
        result.pagesScanned++;

        const { overlays, added } = merge_detected(p.overlays, detected);
        if (added === 0) continue;
        // Only write if nobody saved the page meanwhile (same check as the editor's autosave).
        const updated = await db.transaction(async (tx) => {
          const [row] = await tx
            .update(schema.publication_pages)
            .set({ overlays, overlaysVersion: p.overlaysVersion + 1 })
            .where(and(eq(schema.publication_pages.id, p.id), eq(schema.publication_pages.overlaysVersion, p.overlaysVersion)))
            .returning({ id: schema.publication_pages.id });
          if (row) await replace_page_refs(tx, pub.id, p.pageNumber, overlays);
          return !!row;
        });
        if (!updated) {
          result.pagesSkipped++;
          continue;
        }
        const new_ids = new Set(p.overlays.items.map((h) => h.id));
        const tally = count_added(overlays.items.filter((h) => !new_ids.has(h.id)));
        result.added.links += tally.links;
        result.added.urls += tally.urls;
        result.added.products += tally.products;
        result.added.annotations += tally.annotations;
        result.pagesChanged++;
      }
    } finally {
      doc.destroy();
    }
  }

  if (result.pagesChanged > 0) {
    await db
      .update(schema.publications)
      .set({ draftVersion: sql`${schema.publications.draftVersion} + 1` })
      .where(eq(schema.publications.id, pub.id));
  }
  console.log(`[hotspots] ${pub.id}: ${JSON.stringify(result)}`);
  return result;
}
