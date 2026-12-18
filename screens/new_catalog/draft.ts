import { catalog_recipe_schema, type CatalogLayout, type CatalogPageSize, type CatalogRecipe } from "@/types/catalog";
import type { PublicationLayout } from "@/types/enums";

/**
 * The catalog being built, as the form edits it. toRecipe turns it into the recipe the
 * server validates and renders.
 */

export type ProductSource = "all" | "category" | "brand" | "search" | "skus";

export type SectionDraft = {
  id: string;
  title: string;
  intro: string;
  layout: CatalogLayout;
  source: ProductSource;
  /** Category, brand or search words, depending on the source. */
  value: string;
  skus: string;
  limit: number;
};

export type Draft = {
  title: string;
  subtitle: string;
  coverAssetId: string | null;
  coverThumb: string | null;
  pageSize: CatalogPageSize;
  accentColor: string;
  show: { price: boolean; sku: boolean; brand: boolean; description: boolean };
  contentsPage: boolean;
  dividers: boolean;
  quickAdd: boolean;
  layout: PublicationLayout;
  backText: string;
  backUrl: string;
  sections: SectionDraft[];
};

export const STEPS = ["Products", "Look", "Cover & back", "Review"] as const;

export const MAX_SECTIONS = 30;

export function new_section(fields: Partial<SectionDraft> = {}): SectionDraft {
  return { id: crypto.randomUUID().slice(0, 8), title: "All products", intro: "", layout: "grid4", source: "all", value: "", skus: "", limit: 48, ...fields };
}

export const INITIAL_DRAFT: Draft = {
  title: "",
  subtitle: "",
  coverAssetId: null,
  coverThumb: null,
  pageSize: "a4",
  accentColor: "#1d4d43",
  show: { price: true, sku: true, brand: true, description: false },
  contentsPage: true,
  dividers: true,
  quickAdd: true,
  layout: "booklet",
  backText: "",
  backUrl: "",
  sections: [new_section()],
};

/** "Home > Kitchen > Mugs" → "Mugs", as a section title. */
export const last_category_part = (category: string) => category.split(/[>/]/).pop()!.trim().slice(0, 80);

function section_products(section: SectionDraft) {
  if (section.source === "skus") return { mode: "skus", skus: section.skus.split(/[\s,;]+/).filter(Boolean) };

  return {
    mode: "filter",
    limit: section.limit,
    ...(section.source === "category" && section.value ? { category: section.value } : {}),
    ...(section.source === "brand" && section.value ? { brand: section.value } : {}),
    ...(section.source === "search" && section.value.trim() ? { q: section.value.trim() } : {}),
  };
}

/** The recipe the server gets, or the first problem with the draft in words. */
export function to_recipe(draft: Draft): { recipe: CatalogRecipe } | { error: string } {
  const back_text = draft.backText.trim();
  const back_url = draft.backUrl.trim();

  const parsed = catalog_recipe_schema.safeParse({
    pageSize: draft.pageSize,
    accentColor: draft.accentColor,
    show: draft.show,
    contentsPage: draft.contentsPage,
    dividers: draft.dividers,
    quickAdd: draft.quickAdd,
    cover: { title: draft.title.trim() || "Untitled catalog", subtitle: draft.subtitle.trim() || undefined, imageAssetId: draft.coverAssetId ?? undefined },
    sections: draft.sections.map((section) => ({
      id: section.id,
      title: section.title,
      intro: section.intro.trim() || undefined,
      layout: section.layout,
      products: section_products(section),
    })),
    backPage: back_text || back_url ? { text: back_text || undefined, url: back_url || undefined } : undefined,
  });
  if (parsed.success) return { recipe: parsed.data };

  const issue = parsed.error.issues[0];
  const where = issue.path[0] === "sections" && typeof issue.path[1] === "number" ? `Section ${issue.path[1] + 1}: ` : "";
  return { error: `${where}${issue.message}` };
}
