import { and, asc, eq, inArray, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { CatalogRecipe, CatalogSection } from "@/types/catalog";
import { contains_text } from "../../http/responses";
import { image_loader } from "./images";
import { layout_catalog, type CatalogLayoutResult, type CatalogProduct } from "./layout";
import { create_measure, pdf_page_png, render_catalog_pdf } from "./render";

/**
 * Create catalog, end to end: pick each section's products from the workspace's feeds,
 * lay the pages out, and draw the PDF (all of it for a build, one page for a preview).
 * SERVER ONLY.
 */

const p = schema.products;

/** A section's products: the listed SKUs in that order, or the active products matching the filter. */
export async function section_products(workspace_id: string, section: CatalogSection): Promise<CatalogProduct[]> {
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
    currency: schema.product_feeds.currency,
  };
  const src = section.products;
  const where: SQL[] = [eq(p.workspaceId, workspace_id)];
  if (src.mode === "skus") where.push(inArray(p.sku, src.skus));
  else {
    where.push(eq(p.active, true));
    if (src.category) where.push(contains_text(p.category, src.category));
    if (src.brand) where.push(contains_text(p.brand, src.brand));
    if (src.q) where.push(or(contains_text(p.title, src.q), contains_text(p.sku, src.q))!);
  }
  const rows = await db
    .select(select)
    .from(p)
    .innerJoin(schema.product_feeds, eq(schema.product_feeds.id, p.feedId))
    .where(and(...where))
    .orderBy(asc(p.title))
    .limit(src.mode === "skus" ? 1000 : src.limit);

  const to_product = (r: (typeof rows)[number]): CatalogProduct => ({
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
  if (src.mode === "filter") return rows.map(to_product);
  // Listed SKUs keep their order; the same SKU in several feeds: the active one wins.
  const by_sku = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!by_sku.has(r.sku) || (r.active && !by_sku.get(r.sku)!.active)) by_sku.set(r.sku, r);
  return [...new Set(src.skus)].flatMap((s) => (by_sku.has(s) ? [to_product(by_sku.get(s)!)] : []));
}

/** The laid-out catalog for a recipe. */
export async function layout_for(workspace: { id: string; name: string }, recipe: CatalogRecipe): Promise<CatalogLayoutResult> {
  const sections = await Promise.all(recipe.sections.map(async (section) => ({ section, products: await section_products(workspace.id, section) })));
  return layout_catalog({
    recipe,
    sections,
    workspaceName: workspace.name,
    measure: await create_measure(),
    coverImage: recipe.cover.imageAssetId ? { kind: "asset", assetId: recipe.cover.imageAssetId } : null,
  });
}

/** A problem with the recipe itself (retrying will not help). */
export class CatalogInputError extends Error {}

/** The whole catalog as a PDF, with hotspots. */
export async function build_catalog_pdf(workspace: { id: string; name: string }, recipe: CatalogRecipe) {
  const layout = await layout_for(workspace, recipe);
  if (layout.pages.length <= 2) throw new CatalogInputError("None of the sections has products. Check the categories, brands or SKUs.");
  const pdf = await render_catalog_pdf(layout, image_loader(workspace.id));
  return { pdf, layout };
}

/** One page as a PNG plus the page list, for the builder's preview. */
export async function preview_catalog_page(workspace: { id: string; name: string }, recipe: CatalogRecipe, index: number, width = 640) {
  const layout = await layout_for(workspace, recipe);
  const i = Math.max(0, Math.min(index, layout.pages.length - 1));
  const pdf = await render_catalog_pdf(layout, image_loader(workspace.id), { only: [i], hotspots: false });
  const png = await pdf_page_png(pdf, 0, width);
  return { layout, index: i, png };
}
