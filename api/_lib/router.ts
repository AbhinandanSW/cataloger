import type { PublicUser } from "@/types/models";
import { API_BASE } from "@/utils/apiClient";
import { getSessionUser } from "./auth";
import { errorResponse, forbidden, toErrorResponse, unauthorized } from "./http";

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type HandlerContext = {
  req: Request;
  /** Path params, e.g. { ws: "northwind", id: "…" }. A `*key` wildcard is joined with "/". */
  params: Record<string, string>;
  query: URLSearchParams;
  /** Signed-in user; always set when the route's auth is "user". */
  user: PublicUser | null;
};

export type AuthedContext = HandlerContext & { user: PublicUser };

type Handler = (ctx: HandlerContext) => Promise<Response> | Response;
type AuthedHandler = (ctx: AuthedContext) => Promise<Response> | Response;

export type Route =
  | { method: HttpMethod; path: string; auth: "user"; handler: AuthedHandler }
  | { method: HttpMethod; path: string; auth: "public" | "optional"; handler: Handler };

type Compiled = Route & { regex: RegExp; keys: string[] };

/** "/publications/:id/pages/:n" -> regex with named groups. "*key" matches the rest of the path. */
function compile(route: Route): Compiled {
  const keys: string[] = [];
  const pattern = route.path
    .split("/")
    .map((seg) => {
      if (seg.startsWith(":")) {
        keys.push(seg.slice(1));
        return "([^/]+)";
      }
      if (seg.startsWith("*")) {
        keys.push(seg.slice(1));
        return "(.+)";
      }
      return seg.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { ...route, regex: new RegExp(`^${pattern}/?$`), keys };
}

/**
 * CSRF guard for state-changing requests: if the browser sent an Origin header,
 * it must match the host we are serving. (Session cookies are also SameSite=Lax.)
 * The public viewer endpoints can be called cross-site by embeds later; they will
 * get an explicit allow-list then.
 */
function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients, same-origin form posts in some browsers
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw forbidden("Invalid origin");
  }
  if (originHost !== host) throw forbidden("Cross-site request blocked");
}

export function createRouter(routes: Route[]) {
  const compiled = routes.map(compile);

  /** Routes a request whose URL path starts with API_BASE (e.g. /api/v1/publications/123). */
  return async function dispatch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.startsWith(API_BASE) ? url.pathname.slice(API_BASE.length) || "/" : url.pathname;
    const method = req.method.toUpperCase() as HttpMethod;
    let pathMatched = false;

    for (const route of compiled) {
      const m = route.regex.exec(path);
      if (!m) continue;
      pathMatched = true;
      if (route.method !== method) continue;

      const params: Record<string, string> = {};
      route.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      const ctx: HandlerContext = { req, params, query: url.searchParams, user: null };

      try {
        if (method !== "GET") assertSameOrigin(req);
        if (route.auth !== "public") ctx.user = await getSessionUser(req);
        if (route.auth === "user") {
          if (!ctx.user) throw unauthorized();
          return await route.handler(ctx as AuthedContext);
        }
        return await route.handler(ctx);
      } catch (err) {
        return toErrorResponse(err);
      }
    }

    return pathMatched
      ? errorResponse(405, "method_not_allowed", `${method} is not allowed on ${path}`)
      : errorResponse(404, "not_found", `No API route for ${path}`);
  };
}
