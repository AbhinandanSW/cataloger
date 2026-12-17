import { createRouter } from "@/server/http/router";
import { EXTERNAL_API_BASE, INTERNAL_API_BASE } from "@/common/api_client";
import { serveOpenapiSpec } from "./external/openapi";
import { external_routes } from "./external/routes";
import { internal_routes } from "./internal/routes";

/** Our own pages and the public reader (session cookie). */
export const dispatchInternal = createRouter({ base: INTERNAL_API_BASE, routes: internal_routes, auth: "session" });

/** Clients' platforms (API key), plus the public OpenAPI spec that documents it. */
export const dispatchExternal = createRouter({
  base: EXTERNAL_API_BASE,
  routes: [...external_routes, { method: "GET", path: "/openapi.json", auth: "public", handler: serveOpenapiSpec }],
  auth: "api_key",
});
