import { z } from "zod";

/**
 * A catalog built from the product feed (Create catalog): which products go in, in what
 * sections and layouts, and how it looks. Stored on the publication (publications.recipe) so
 * it can be rebuilt with fresh prices. The server turns it into a PDF (server/services/catalog).
 */

export const CATALOG_LAYOUTS = ["grid4", "grid9", "hero", "list"] as const;
export type CatalogLayout = (typeof CATALOG_LAYOUTS)[number];

export const CATALOG_LAYOUT_LABELS: Record<CatalogLayout, { label: string; help: string; perPage: number }> = {
  grid4: { label: "Grid of 4", help: "Two by two, large pictures", perPage: 4 },
  grid9: { label: "Grid of 9", help: "Three by three, compact", perPage: 9 },
  hero: { label: "Spotlight", help: "One large product and four smaller ones", perPage: 5 },
  list: { label: "List", help: "Picture beside name, description and price", perPage: 4 },
};

export const CATALOG_PAGE_SIZES = ["a4", "letter", "square"] as const;
export type CatalogPageSize = (typeof CATALOG_PAGE_SIZES)[number];

/** Page sizes in PDF points (1/72 inch). */
export const PAGE_SIZE_POINTS: Record<CatalogPageSize, { w: number; h: number; label: string }> = {
  a4: { w: 595, h: 842, label: "A4 portrait" },
  letter: { w: 612, h: 792, label: "US Letter portrait" },
  square: { w: 720, h: 720, label: "Square" },
};

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1d4d43");
const web_url = z
  .string()
  .trim()
  .max(2048, "That web address is too long")
  .regex(/^https?:\/\/[^\s/$.?#].[^\s]*$/i, "Enter a web address starting with https://");

/** Which products a section shows: picked by SKU (in that order), or by filter. */
export const catalog_products_schema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("skus"),
    skus: z.array(z.string().trim().min(1)).min(1, "Add at least one SKU").max(300),
  }),
  z.object({
    mode: z.literal("filter"),
    category: z.string().trim().max(200).optional(),
    brand: z.string().trim().max(200).optional(),
    q: z.string().trim().max(200).optional(),
    limit: z.number().int().min(1).max(300).default(48),
  }),
]);
export type CatalogProducts = z.infer<typeof catalog_products_schema>;

export const catalog_section_schema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1, "Give the section a title").max(80),
  intro: z.string().trim().max(600).optional(),
  layout: z.enum(CATALOG_LAYOUTS).default("grid4"),
  products: catalog_products_schema,
});
export type CatalogSection = z.infer<typeof catalog_section_schema>;

export const catalog_recipe_schema = z.object({
  pageSize: z.enum(CATALOG_PAGE_SIZES).default("a4"),
  accentColor: hex.default("#1d4d43"),
  /** What each product card shows. */
  show: z
    .object({
      price: z.boolean().default(true),
      sku: z.boolean().default(true),
      brand: z.boolean().default(true),
      description: z.boolean().default(false),
    })
    .default({ price: true, sku: true, brand: true, description: false }),
  /** A contents page after the cover (only with two or more sections). */
  contentsPage: z.boolean().default(true),
  /** A divider page before each section, with its title and intro. */
  dividers: z.boolean().default(true),
  /** "+ Add to cart" on product hotspots. */
  quickAdd: z.boolean().default(true),
  cover: z.object({
    title: z.string().trim().min(1, "Give the catalog a title").max(120),
    subtitle: z.string().trim().max(200).optional(),
    /** An image from Media; without one the cover shows the first products. */
    imageAssetId: z.string().optional(),
  }),
  sections: z.array(catalog_section_schema).min(1, "Add at least one section").max(30),
  backPage: z
    .object({
      text: z.string().trim().max(300).optional(),
      url: web_url.optional(),
    })
    .optional(),
});
export type CatalogRecipe = z.infer<typeof catalog_recipe_schema>;
export type CatalogRecipeInput = z.input<typeof catalog_recipe_schema>;
