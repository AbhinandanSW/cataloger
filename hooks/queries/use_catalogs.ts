"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CatalogPreview, ProductFacets, PublicationDetail, PublicationSummary } from "@/types/api";
import type { CatalogRecipe } from "@/types/catalog";
import type { PublicationLayout } from "@/types/enums";
import { apiFetch } from "@/common/api_client";
import { publicationKeys } from "./use_publications";

/** Categories and brands of the workspace's products, for picking what goes into a catalog. */
export function useProductFacets(ws: string) {
  return useQuery({
    queryKey: ["products", ws, "facets"],
    queryFn: () => apiFetch<ProductFacets>(`/workspaces/${ws}/products/facets`),
    staleTime: 60_000,
  });
}

/** One page of a recipe as a picture (null recipe: nothing to preview yet). */
export function useCatalogPreview(ws: string, recipe: CatalogRecipe | null, page: number) {
  return useQuery({
    queryKey: ["catalog-preview", ws, recipe, page],
    queryFn: () => apiFetch<CatalogPreview>(`/workspaces/${ws}/catalogs/preview`, { method: "POST", body: { recipe, page } }),
    enabled: recipe !== null,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useCreateCatalog(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; folderId?: string | null; layout: PublicationLayout; recipe: CatalogRecipe }) =>
      apiFetch<PublicationSummary>(`/workspaces/${ws}/catalogs`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: publicationKeys.all(ws) }),
  });
}

/** Builds the catalog again from the feed (fresh products and prices), optionally with a changed recipe. */
export function useRebuildCatalog(ws: string, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (recipe?: CatalogRecipe) => apiFetch<PublicationDetail>(`/publications/${id}/rebuild`, { method: "POST", body: recipe ? { recipe } : {} }),
    onSuccess: (pub) => {
      qc.setQueryData(publicationKeys.one(id), pub);
      qc.invalidateQueries({ queryKey: publicationKeys.all(ws) });
      qc.invalidateQueries({ queryKey: publicationKeys.pages(id) });
    },
  });
}
