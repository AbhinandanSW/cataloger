import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { catalog_recipe_schema } from "@/types/catalog";
import { build_catalog_pdf, CatalogInputError } from "@/server/services/catalog/build";
import { enqueue_job } from "@/server/services/jobs";
import { put_file } from "@/server/services/storage";
import type { ClaimedJob } from "@/worker/queue";

/**
 * catalog.build — draws a catalog's PDF from its recipe and the product feed, stores it as
 * the publication's source and sets the table of contents, then hands over to pdf.process,
 * which makes the pages and turns the PDF's hotspot comments into hotspots.
 * Payload: { publicationId, rebuild?: boolean } (rebuild: replace the old hotspots).
 */
export async function build_catalog(job: ClaimedJob): Promise<void> {
  const publication_id = String(job.payload.publicationId);
  const [row] = await db
    .select({ pub: schema.publications, workspace: { id: schema.workspaces.id, name: schema.workspaces.name } })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(eq(schema.publications.id, publication_id));
  if (!row?.pub.recipe) {
    console.log(`[catalog] publication ${publication_id} is gone or has no recipe; skipping`);
    return;
  }
  const set_state = (values: Partial<typeof schema.publications.$inferInsert>) =>
    db.update(schema.publications).set(values).where(eq(schema.publications.id, publication_id));

  try {
    await set_state({ processingStatus: "processing", processingProgress: 0, processingError: null });
    const started = Date.now();
    const recipe = catalog_recipe_schema.parse(row.pub.recipe);
    const { pdf, layout } = await build_catalog_pdf(row.workspace, recipe);

    const source_id = crypto.randomUUID();
    const file_key = `pdfs/${publication_id}/${source_id}.pdf`;
    await put_file(file_key, pdf);
    await db.transaction(async (tx) => {
      await tx.insert(schema.publication_sources).values({
        id: source_id,
        publicationId: publication_id,
        fileKey: file_key,
        fileName: `${row.pub.slug}.pdf`,
        fileSize: pdf.byteLength,
        pageCount: layout.pages.length,
        uploadedBy: row.pub.createdBy,
      });
      await tx
        .update(schema.publications)
        .set({ currentSourceId: source_id, toc: layout.toc, processingStatus: "queued" })
        .where(eq(schema.publications.id, publication_id));
    });
    await enqueue_job("pdf.process", {
      publicationId: publication_id,
      sourceId: source_id,
      autoHotspots: { annotations: true, links: false, urls: false, products: false },
      ...(job.payload.rebuild ? { freshHotspots: true } : {}),
    }, { workspaceId: row.pub.workspaceId });
    console.log(
      `[catalog] ${publication_id}: ${layout.pages.length} pages, ${(pdf.byteLength / 1024).toFixed(0)} KB in ${((Date.now() - started) / 1000).toFixed(1)} s`,
    );
  } catch (err) {
    const final = job.attempts >= job.maxAttempts || err instanceof CatalogInputError;
    const message = err instanceof Error ? err.message : String(err);
    await set_state({ processingStatus: final ? "failed" : "queued", processingError: final ? message : `Retrying: ${message}` });
    if (err instanceof CatalogInputError) return; // shown on the publication; nothing to retry
    throw err;
  }
}
