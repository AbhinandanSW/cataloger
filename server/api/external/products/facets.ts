import { define_endpoint } from "@/server/api/external/endpoint";
import { get_product_facets } from "@/server/api/internal/products/facets";

/** GET /api/v1/workspaces/:ws/products/facets */
export const get_product_facets_endpoint = define_endpoint({
  method: "GET",
  path: "/workspaces/:ws/products/facets",
  tag: "Products",
  access: "read",
  summary: "List product categories and brands",
  description: "Categories and brands of the active products, with counts.",
  returns: "Categories and brands with counts.",
  handler: get_product_facets,
});
