import { define_endpoint } from "@/server/api/external/endpoint";
import { search_products } from "@/server/api/internal/products/search";
import { search_query } from "@/server/services/products";

/** GET /api/v1/workspaces/:ws/products */
export const search_products_endpoint = define_endpoint({
  method: "GET",
  path: "/workspaces/:ws/products",
  tag: "Products",
  access: "read",
  summary: "Search products",
  description: "Search by title or SKU with `q`.",
  query: search_query,
  returns: "A page of products.",
  handler: search_products,
});
