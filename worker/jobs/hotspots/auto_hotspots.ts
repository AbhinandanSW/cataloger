import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { detectHotspotsBody, type DetectHotspotsResult } from "@/types/api";
import type { Hotspot } from "@/types/overlay";
import { getFile } from "@/server/services/storage";
import { replacePageRefs } from "@/server/services/product_refs";
import { buildProductIndex, mergeDetected, type ProductIndex } from "./detect";
import { detectForOutput, readPage } from "@/worker/jobs/pdf/page";
import type { ClaimedJob } from "@/worker/queue";

/**
 * Reading what auto-hotspotting needs out of a mupdf page, and the
 * hotspots.detect job (run from the editor on an existing publication).
 */

type Mupdf = typeof import("mupdf");

export { readPage, safeLinks, detectForOutput, type PageReading } from "@/worker/jobs/pdf/page";

/** Lookups over every active product in the workspace's feeds. */
export async function loadProductIndex(workspaceId: string): Promise<ProductIndex> {
  const rows = await db
    .select({ sku: schema.products.sku, title: schema.products.title, gtin: schema.products.gtin, url: schema.products.url })
    .from(schema.products)
    .where(and(eq(schema.products.workspaceId, workspaceId), eq(schema.products.active, true)));
  return buildProductIndex(rows);
}

/** Tally of what was added, by kind (ids look like auto_<kind>_…). */
export function countAdded(items: Hotspot[]) {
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
export async function detectHotspots(job: ClaimedJob): Promise<DetectHotspotsResult> {
  const publicationId = String(job.payload.publicationId);
  const opts = detectHotspotsBody.parse(job.payload.options ?? {});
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
    .where(eq(schema.publications.id, publicationId));
  if (!pub) return result;

  const products = opts.products ? await loadProductIndex(pub.workspaceId) : undefined;
  result.catalogSize = products?.size ?? 0;

  const pages = await db
    .select({
      id: schema.publicationPages.id,
      pageNumber: schema.publicationPages.pageNumber,
      sourceId: schema.publicationPages.sourceId,
      sourcePage: schema.publicationPages.sourcePage,
      split: schema.publicationPages.split,
      overlays: schema.publicationPages.overlays,
      overlaysVersion: schema.publicationPages.overlaysVersion,
    })
    .from(schema.publicationPages)
    .where(
      and(
        eq(schema.publicationPages.publicationId, pub.id),
        gt(schema.publicationPages.pageNumber, 0),
        opts.pages?.length ? inArray(schema.publicationPages.pageNumber, opts.pages) : undefined,
      ),
    )
    .orderBy(asc(schema.publicationPages.pageNumber));
  if (pages.length === 0) return result;

  const sourceIds = [...new Set(pages.flatMap((p) => (p.sourceId ? [p.sourceId] : [])))];
  const sources = await db
    .select({ id: schema.publicationSources.id, fileKey: schema.publicationSources.fileKey })
    .from(schema.publicationSources)
    .where(inArray(schema.publicationSources.id, sourceIds));

  const mupdf: Mupdf = await import("mupdf");
  for (const source of sources) {
    const doc = mupdf.Document.openDocument(await getFile(source.fileKey), "application/pdf");
    try {
      for (const p of pages.filter((x) => x.sourceId === source.id)) {
        if (p.sourcePage >= doc.countPages()) continue;
        const page = doc.loadPage(p.sourcePage);
        const reading = readPage(doc, page, opts.links);
        let detected: Hotspot[];
        try {
          detected = detectForOutput(reading, p.pageNumber, p.split, opts, products);
        } finally {
          reading.destroy();
          page.destroy();
        }
        result.pagesScanned++;

        const { overlays, added } = mergeDetected(p.overlays, detected);
        if (added === 0) continue;
        // Only write if nobody saved the page meanwhile (same check as the editor's autosave).
        const updated = await db.transaction(async (tx) => {
          const [row] = await tx
            .update(schema.publicationPages)
            .set({ overlays, overlaysVersion: p.overlaysVersion + 1 })
            .where(and(eq(schema.publicationPages.id, p.id), eq(schema.publicationPages.overlaysVersion, p.overlaysVersion)))
            .returning({ id: schema.publicationPages.id });
          if (row) await replacePageRefs(tx, pub.id, p.pageNumber, overlays);
          return !!row;
        });
        if (!updated) {
          result.pagesSkipped++;
          continue;
        }
        const newIds = new Set(p.overlays.items.map((h) => h.id));
        const tally = countAdded(overlays.items.filter((h) => !newIds.has(h.id)));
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
