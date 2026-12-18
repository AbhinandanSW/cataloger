import { z } from "zod";
import { json } from "@/server/http/responses";
import { BRAND } from "@/common/brand";
import type { Endpoint } from "./endpoint";
import { external_endpoints } from "./routes";

/**
 * The external API described as OpenAPI 3.1, built from the endpoint files so the docs
 * can never drift from the code. Served at GET /api/v1/openapi.json and shown on /docs/api.
 */

const ERROR_RESPONSE = {
  description: "An error. `error.code` is stable; `error.message` is for people.",
  content: {
    "application/json": {
      schema: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: { code: { type: "string" }, message: { type: "string" }, details: {} },
            required: ["code", "message"],
          },
        },
      },
    },
  },
};

/** "/publications/:id" -> "/publications/{id}" */
const openapi_path = (path: string) => path.replace(/:(\w+)/g, "{$1}");

function path_parameters(path: string) {
  return [...path.matchAll(/:(\w+)/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
    description: name === "ws" ? "Workspace slug" : undefined,
  }));
}

function query_parameters(endpoint: Endpoint) {
  if (!endpoint.query) return [];

  const schema = z.toJSONSchema(endpoint.query, { io: "input", unrepresentable: "any" }) as {
    properties?: Record<string, { description?: string }>;
    required?: string[];
  };
  return Object.entries(schema.properties ?? {}).map(([name, property]) => ({
    name,
    in: "query",
    required: schema.required?.includes(name) ?? false,
    description: property.description,
    schema: property,
  }));
}

function operation(endpoint: Endpoint) {
  return {
    tags: [endpoint.tag],
    summary: endpoint.summary,
    description: endpoint.description,
    "x-access": endpoint.access,
    parameters: [...path_parameters(endpoint.path), ...query_parameters(endpoint)],
    ...(endpoint.body && {
      requestBody: {
        required: true,
        content: { "application/json": { schema: z.toJSONSchema(endpoint.body, { io: "input", unrepresentable: "any" }) } },
      },
    }),
    responses: {
      "200": { description: endpoint.returns },
      "400": ERROR_RESPONSE,
      "401": ERROR_RESPONSE,
      "403": ERROR_RESPONSE,
      "404": ERROR_RESPONSE,
    },
  };
}

export function build_openapi_spec(server_url: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const endpoint of external_endpoints) {
    const path = openapi_path(endpoint.path);
    paths[path] ??= {};
    paths[path][endpoint.method.toLowerCase()] = operation(endpoint);
  }

  return {
    openapi: "3.1.0",
    info: {
      title: `${BRAND.name} API`,
      version: "1",
      description:
        "Read and manage publications, products, analytics and orders from your own platform. " +
        "Create a key under Settings → API; send it as `Authorization: Bearer fbk_…`. " +
        "Each operation's `x-access` says which key it needs: a read key calls read operations, a write key calls both.",
    },
    servers: [{ url: server_url }],
    security: [{ api_key: [] }],
    components: { securitySchemes: { api_key: { type: "http", scheme: "bearer" } } },
    tags: [...new Set(external_endpoints.map((endpoint) => endpoint.tag))].map((name) => ({ name })),
    paths,
  };
}

/** GET /api/v1/openapi.json — public, so docs tools can load it without a key. */
export function serve_openapi_spec({ req }: { req: Request }) {
  const url = new URL(req.url);
  return json(build_openapi_spec(`${url.origin}/api/v1`), { headers: { "Cache-Control": "public, max-age=300" } });
}
