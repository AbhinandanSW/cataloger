import type { ZodType } from "zod";
import type { AuthedContext, HttpMethod, Route } from "@/server/http/router";

/**
 * One request of the external API: how it is routed, and how it is documented in the
 * OpenAPI spec (server/api/external/openapi.ts) that clients read.
 */
export type Endpoint = {
  method: HttpMethod;
  /** Express-style path, e.g. "/publications/:id". */
  path: string;
  /** Group in the docs. */
  tag: string;
  summary: string;
  description?: string;
  /** "read" keys can call read endpoints; "write" keys can call both. */
  access: "read" | "write";
  query?: ZodType;
  body?: ZodType;
  /** What a successful call returns, in plain words. */
  returns: string;
  handler: (ctx: AuthedContext) => Promise<Response> | Response;
};

export const define_endpoint = (endpoint: Endpoint) => endpoint;

/** Every external request needs an API key, so all routes are "user" routes. */
export const to_route = ({ method, path, handler }: Endpoint): Route => ({ method, path, auth: "user", handler });
