import { defineEndpoint } from "@/server/api/external/endpoint";
import { get_product } from "@/server/api/internal/products/get";

/** GET /api/v1/products/:id */
export const get_product_endpoint = defineEndpoint({
  method: "GET",
  path: "/products/:id",
  tag: "Products",
  access: "read",
  summary: "Get a product",
  description: "One product.",
  returns: "The product.",
  handler: get_product,
});
