import { get_session_user } from "@/server/auth/session";
import { bearer_api_key, user_from_api_key } from "@/server/auth/api_keys";
import type { PublicUser } from "@/types/models";
import { error_response, forbidden, to_error_response, unauthorized } from "./responses";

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
function assert_same_origin(req: Request) {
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

/**
 * DNS-rebinding guard: when ALLOWED_HOSTS is set (the local product sets it to the loopback
 * names), the Host header must name one of them. A page on another site whose name was
 * re-pointed at 127.0.0.1 sends its own name as Host, so it gets no API answer.
 */
const ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS ?? "")
  .split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

function host_name(host: string): string {
  const h = host.trim().toLowerCase();
  if (h.startsWith("[")) return h.slice(0, h.indexOf("]") + 1);
  return h.split(":")[0];
}

function assert_allowed_host(req: Request) {
  if (ALLOWED_HOSTS.length === 0) return;
  const host = req.headers.get("host");
  if (!host || !ALLOWED_HOSTS.includes(host_name(host))) throw forbidden("Unknown host");
}

async function find_user(req: Request, source: AuthSource): Promise<PublicUser | null> {
  if (source === "session") return get_session_user(req);

  const key = bearer_api_key(req);
  return key ? user_from_api_key(key) : null;
}

/** Builds the request handler for one API: every path under `base` is matched against `routes`. */
export function create_router({ base, routes, auth }: { base: string; routes: Route[]; auth: AuthSource }) {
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
        assert_allowed_host(req);
        if (auth === "session" && method !== "GET") assert_same_origin(req);
        if (route.auth !== "public") ctx.user = await find_user(req, auth);

        if (route.auth === "user") {
          if (!ctx.user) throw unauthorized(auth === "api_key" ? "An API key is required" : undefined);
          return await route.handler(ctx as AuthedContext);
        }
        return await route.handler(ctx);
      } catch (err) {
        return to_error_response(err);
      }
    }

    return path_matched
      ? error_response(405, "method_not_allowed", `${method} is not allowed on ${path}`)
      : error_response(404, "not_found", `No API route for ${path}`);
  };
}
