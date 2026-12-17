import { and, asc, eq, inArray, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { CatalogRecipe, CatalogSection } from "@/types/catalog";
import { containsText } from "../../http/responses";
import { imageLoader } from "./images";
import { layoutCatalog, type CatalogLayoutResult, type CatalogProduct } from "./layout";
import { createMeasure, pdfPagePng, renderCatalogPdf } from "./render";

/**
 * Create catalog, end to end: pick each section's products from the workspace's feeds,
 * lay the pages out, and draw the PDF (all of it for a build, one page for a preview).
 * SERVER ONLY.
 */

const p = schema.products;

/** A section's products: the listed SKUs in that order, or the active products matching the filter. */
export async function sectionProducts(workspaceId: string, section: CatalogSection): Promise<CatalogProduct[]> {
  const select = {
    sku: p.sku,
    title: p.title,
    brand: p.brand,
    description: p.description,
    price: p.price,
    salePrice: p.salePrice,
    images: p.images,
    url: p.url,
    active: p.active,
    currency: schema.productFeeds.currency,
  };
  const src = section.products;
  const where: SQL[] = [eq(p.workspaceId, workspaceId)];
  if (src.mode === "skus") where.push(inArray(p.sku, src.skus));
  else {
    where.push(eq(p.active, true));
    if (src.category) where.push(containsText(p.category, src.category));
    if (src.brand) where.push(containsText(p.brand, src.brand));
    if (src.q) where.push(or(containsText(p.title, src.q), containsText(p.sku, src.q))!);
  }
  const rows = await db
    .select(select)
    .from(p)
    .innerJoin(schema.productFeeds, eq(schema.productFeeds.id, p.feedId))
    .where(and(...where))
    .orderBy(asc(p.title))
    .limit(src.mode === "skus" ? 1000 : src.limit);

  const toProduct = (r: (typeof rows)[number]): CatalogProduct => ({
    sku: r.sku,
    title: r.title,
    brand: r.brand,
    description: r.description,
    price: r.price,
    salePrice: r.salePrice,
    currency: r.currency,
    image: r.images[0] ?? null,
    url: r.url,
  });
  if (src.mode === "filter") return rows.map(toProduct);
  // Listed SKUs keep their order; the same SKU in several feeds: the active one wins.
  const bySku = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!bySku.has(r.sku) || (r.active && !bySku.get(r.sku)!.active)) bySku.set(r.sku, r);
  return [...new Set(src.skus)].flatMap((s) => (bySku.has(s) ? [toProduct(bySku.get(s)!)] : []));
}

/** The laid-out catalog for a recipe. */
export async function layoutFor(workspace: { id: string; name: string }, recipe: CatalogRecipe): Promise<CatalogLayoutResult> {
  const sections = await Promise.all(recipe.sections.map(async (section) => ({ section, products: await sectionProducts(workspace.id, section) })));
  return layoutCatalog({
    recipe,
    sections,
    workspaceName: workspace.name,
    measure: await createMeasure(),
    coverImage: recipe.cover.imageAssetId ? { kind: "asset", assetId: recipe.cover.imageAssetId } : null,
  });
}

/** A problem with the recipe itself (retrying will not help). */
export class CatalogInputError extends Error {}

/** The whole catalog as a PDF, with hotspots. */
export async function buildCatalogPdf(workspace: { id: string; name: string }, recipe: CatalogRecipe) {
  const layout = await layoutFor(workspace, recipe);
  if (layout.pages.length <= 2) throw new CatalogInputError("None of the sections has products. Check the categories, brands or SKUs.");
  const pdf = await renderCatalogPdf(layout, imageLoader(workspace.id));
  return { pdf, layout };
}

/** One page as a PNG plus the page list, for the builder's preview. */
export async function previewCatalogPage(workspace: { id: string; name: string }, recipe: CatalogRecipe, index: number, width = 640) {
  const layout = await layoutFor(workspace, recipe);
  const i = Math.max(0, Math.min(index, layout.pages.length - 1));
  const pdf = await renderCatalogPdf(layout, imageLoader(workspace.id), { only: [i], hotspots: false });
  const png = await pdfPagePng(pdf, 0, width);
  return { layout, index: i, png };
}
