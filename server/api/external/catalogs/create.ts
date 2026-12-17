import { defineEndpoint } from "@/server/api/external/endpoint";
import { create_catalog } from "@/server/api/internal/catalogs/create";
import { createCatalogBody } from "@/types/api";

/** POST /api/v1/workspaces/:ws/catalogs */
export const create_catalog_endpoint = defineEndpoint({
  method: "POST",
  path: "/workspaces/:ws/catalogs",
  tag: "Catalogs",
  access: "write",
  summary: "Create a catalog from products",
  description: "Builds a catalog from a recipe (which products, layout, cover) and queues its conversion.",
  body: createCatalogBody,
  returns: "The new publication.",
  handler: create_catalog,
});
