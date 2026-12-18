import { define_endpoint } from "@/server/api/external/endpoint";
import { rebuild_catalog } from "@/server/api/internal/catalogs/rebuild";
import { rebuild_catalog_body } from "@/types/api";

/** POST /api/v1/publications/:id/rebuild */
export const rebuild_catalog_endpoint = define_endpoint({
  method: "POST",
  path: "/publications/:id/rebuild",
  tag: "Catalogs",
  access: "write",
  summary: "Rebuild a catalog",
  description: "Builds the catalog again with fresh products and prices, optionally with a new recipe.",
  body: rebuild_catalog_body,
  returns: "The publication, queued for conversion.",
  handler: rebuild_catalog,
});
