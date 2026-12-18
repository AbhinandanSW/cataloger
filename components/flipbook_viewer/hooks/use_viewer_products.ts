import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api_fetch } from "@/common/api_client";
import type { ProductCard } from "@/types/api";

/**
 * Live product data (price, stock, images) for SKUs in a publication. One cache entry per
 * publication and list of SKUs, shared by hotspots, the product panel and the sidebar.
 */

const products_key = (publication_id: string, skus: string[]) => ["products", publication_id, skus] as const;

const resolve_products = (publication_id: string, skus: string[]) =>
  api_fetch<ProductCard[]>("/v/products/resolve", { method: "POST", body: { publicationId: publication_id, skus } });

export function useViewerProducts(publication_id: string, skus: string[]) {
  return useQuery({
    queryKey: products_key(publication_id, skus),
    queryFn: () => resolve_products(publication_id, skus),
    enabled: skus.length > 0,
    staleTime: 60_000,
  });
}

/** The same data outside render, e.g. on a click. Uses the cache when it is fresh. */
export function fetch_viewer_products(query_client: QueryClient, publication_id: string, skus: string[]) {
  return query_client.fetchQuery({
    queryKey: products_key(publication_id, skus),
    queryFn: () => resolve_products(publication_id, skus),
    staleTime: 60_000,
  });
}
