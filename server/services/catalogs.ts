import { schema } from "@/server/db/client";

/**
 * Create catalog: publications built from the product feed instead of an uploaded PDF.
 * The recipe is stored on the publication; the catalog.build job draws the PDF and the usual
 * conversion makes the pages (worker/jobs/catalog_build.ts).
 */

export const p = schema.publications;
