import { defineEndpoint } from "@/server/api/external/endpoint";
import { search_products } from "@/server/api/internal/products/search";
import { searchQuery } from "@/server/services/products";

/** GET /api/v1/workspaces/:ws/products */
export const search_products_endpoint = defineEndpoint({
  method: "GET",
  path: "/workspaces/:ws/products",
  tag: "Products",
  access: "read",
  summary: "Search products",
  description: "Search by title or SKU with `q`.",
  query: searchQuery,
  returns: "A page of products.",
  handler: search_products,
});
