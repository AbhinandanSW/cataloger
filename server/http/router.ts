import { getSessionUser } from "@/server/auth/session";
import { bearerApiKey, userFromApiKey } from "@/server/auth/api_keys";
import type { PublicUser } from "@/types/models";
import { errorResponse, forbidden, toErrorResponse, unauthorized } from "./responses";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type HandlerContext = {
  req: Request;
  /** Path params, e.g. { ws: "northwind", id: "…" }. A `*key` wildcard is joined with "/". */
  params: Record<string, string>;
  query: URLSearchParams;
  /** The signed-in user, or the API key's user. Always set when the route's auth is "user". */
  user: PublicUser | null;
};

export type AuthedContext = HandlerContext & { user: PublicUser };

type Handler = (ctx: HandlerContext) => Promise<Response> | Response;
type AuthedHandler = (ctx: AuthedContext) => Promise<Response> | Response;

/**
 * auth: "user"     must be signed in (session or API key, depending on the API)
 *       "optional" user set if signed in
 *       "public"   no user lookup
 */
export type Route =
  | { method: HttpMethod; path: string; auth: "user"; handler: AuthedHandler }
  | { method: HttpMethod; path: string; auth: "public" | "optional"; handler: Handler };

type CompiledRoute = Route & { regex: RegExp; keys: string[] };

/**
 * How a router finds the caller:
 *   "session"  the internal API, used by our own pages (session cookie)
 *   "api_key"  the external API, used by clients' platforms (`Authorization: Bearer fbk_…`)
 */
type AuthSource = "session" | "api_key";

/** "/publications/:id/pages/:n" -> regex. ":name" matches one segment, "*name" the rest. */
function compile(route: Route): CompiledRoute {
  const keys: string[] = [];
  const pattern = route.path
    .split("/")
    .map((segment) => {
      if (segment.startsWith(":") || segment.startsWith("*")) {
        keys.push(segment.slice(1));
        return segment.startsWith(":") ? "([^/]+)" : "(.+)";
      }
      return segment.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");

  return { ...route, regex: new RegExp(`^${pattern}/?$`), keys };
}

/**
 * CSRF guard for cookie-authenticated writes: when the browser sends an Origin header, it must
 * be the host we serve. Session cookies are also SameSite=Lax.
 */
function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;

  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let origin_host: string;
  try {
    origin_host = new URL(origin).host;
  } catch {
    throw forbidden("Invalid origin");
  }
  if (origin_host !== host) throw forbidden("Cross-site request blocked");
}

async function findUser(req: Request, source: AuthSource): Promise<PublicUser | null> {
  if (source === "session") return getSessionUser(req);

  const key = bearerApiKey(req);
  return key ? userFromApiKey(key) : null;
}

/** Builds the request handler for one API: every path under `base` is matched against `routes`. */
export function createRouter({ base, routes, auth }: { base: string; routes: Route[]; auth: AuthSource }) {
  const compiled = routes.map(compile);

  return async function dispatch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) || "/" : url.pathname;
    const method = req.method.toUpperCase() as HttpMethod;
    let path_matched = false;

    for (const route of compiled) {
      const match = route.regex.exec(path);
      if (!match) continue;
      path_matched = true;
      if (route.method !== method) continue;

      const params: Record<string, string> = {};
      route.keys.forEach((key, i) => (params[key] = decodeURIComponent(match[i + 1])));
      const ctx: HandlerContext = { req, params, query: url.searchParams, user: null };

      try {
        if (auth === "session" && method !== "GET") assertSameOrigin(req);
        if (route.auth !== "public") ctx.user = await findUser(req, auth);

        if (route.auth === "user") {
          if (!ctx.user) throw unauthorized(auth === "api_key" ? "An API key is required" : undefined);
          return await route.handler(ctx as AuthedContext);
        }
        return await route.handler(ctx);
      } catch (err) {
        return toErrorResponse(err);
      }
    }

    return path_matched
      ? errorResponse(405, "method_not_allowed", `${method} is not allowed on ${path}`)
      : errorResponse(404, "not_found", `No API route for ${path}`);
  };
}
