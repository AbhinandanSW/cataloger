import { defineEndpoint } from "@/server/api/external/endpoint";
import { rebuild_catalog } from "@/server/api/internal/catalogs/rebuild";
import { rebuildCatalogBody } from "@/types/api";

/** POST /api/v1/publications/:id/rebuild */
export const rebuild_catalog_endpoint = defineEndpoint({
  method: "POST",
  path: "/publications/:id/rebuild",
  tag: "Catalogs",
  access: "write",
  summary: "Rebuild a catalog",
  description: "Builds the catalog again with fresh products and prices, optionally with a new recipe.",
  body: rebuildCatalogBody,
  returns: "The publication, queued for conversion.",
  handler: rebuild_catalog,
});
