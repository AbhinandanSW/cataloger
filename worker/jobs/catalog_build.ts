import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { catalogRecipeSchema } from "@/types/catalog";
import { buildCatalogPdf, CatalogInputError } from "@/server/services/catalog/build";
import { enqueueJob } from "@/server/services/jobs";
import { putFile } from "@/server/services/storage";
import type { ClaimedJob } from "@/worker/queue";

/**
 * catalog.build — draws a catalog's PDF from its recipe and the product feed, stores it as
 * the publication's source and sets the table of contents, then hands over to pdf.process,
 * which makes the pages and turns the PDF's hotspot comments into hotspots.
 * Payload: { publicationId, rebuild?: boolean } (rebuild: replace the old hotspots).
 */
export async function buildCatalog(job: ClaimedJob): Promise<void> {
  const publicationId = String(job.payload.publicationId);
  const [row] = await db
    .select({ pub: schema.publications, workspace: { id: schema.workspaces.id, name: schema.workspaces.name } })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(eq(schema.publications.id, publicationId));
  if (!row?.pub.recipe) {
    console.log(`[catalog] publication ${publicationId} is gone or has no recipe; skipping`);
    return;
  }
  const setState = (values: Partial<typeof schema.publications.$inferInsert>) =>
    db.update(schema.publications).set(values).where(eq(schema.publications.id, publicationId));

  try {
    await setState({ processingStatus: "processing", processingProgress: 0, processingError: null });
    const started = Date.now();
    const recipe = catalogRecipeSchema.parse(row.pub.recipe);
    const { pdf, layout } = await buildCatalogPdf(row.workspace, recipe);

    const sourceId = crypto.randomUUID();
    const fileKey = `pdfs/${publicationId}/${sourceId}.pdf`;
    await putFile(fileKey, pdf);
    await db.transaction(async (tx) => {
      await tx.insert(schema.publicationSources).values({
        id: sourceId,
        publicationId,
        fileKey,
        fileName: `${row.pub.slug}.pdf`,
        fileSize: pdf.byteLength,
        pageCount: layout.pages.length,
        uploadedBy: row.pub.createdBy,
      });
      await tx
        .update(schema.publications)
        .set({ currentSourceId: sourceId, toc: layout.toc, processingStatus: "queued" })
        .where(eq(schema.publications.id, publicationId));
    });
    await enqueueJob("pdf.process", {
      publicationId,
      sourceId,
      autoHotspots: { annotations: true, links: false, urls: false, products: false },
      ...(job.payload.rebuild ? { freshHotspots: true } : {}),
    });
    console.log(
      `[catalog] ${publicationId}: ${layout.pages.length} pages, ${(pdf.byteLength / 1024).toFixed(0)} KB in ${((Date.now() - started) / 1000).toFixed(1)} s`,
    );
  } catch (err) {
    const final = job.attempts >= job.maxAttempts || err instanceof CatalogInputError;
    const message = err instanceof Error ? err.message : String(err);
    await setState({ processingStatus: final ? "failed" : "queued", processingError: final ? message : `Retrying: ${message}` });
    if (err instanceof CatalogInputError) return; // shown on the publication; nothing to retry
    throw err;
  }
}
