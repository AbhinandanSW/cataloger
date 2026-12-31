import { get_session_user } from "@/server/auth/session";
import type { PublicUser } from "@/types/models";
import { bad_request, error_response, forbidden, to_error_response, unauthorized } from "./responses";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type HandlerContext = {
  req: Request;
  /** Path params, e.g. { ws: "northwind", id: "…" }. A `*key` wildcard is joined with "/". */
  params: Record<string, string>;
  query: URLSearchParams;
  /** The signed-in user. Always set when the route's auth is "user". */
  user: PublicUser | null;
};

export type AuthedContext = HandlerContext & { user: PublicUser };

type Handler = (ctx: HandlerContext) => Promise<Response> | Response;
type AuthedHandler = (ctx: AuthedContext) => Promise<Response> | Response;

/**
 * auth: "user"     must be signed in (session cookie)
 *       "optional" user set if signed in
 *       "public"   no user lookup
 */
export type Route =
  | { method: HttpMethod; path: string; auth: "user"; handler: AuthedHandler }
  | { method: HttpMethod; path: string; auth: "public" | "optional"; handler: Handler };

type CompiledRoute = Route & { regex: RegExp; keys: string[] };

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
 * CSRF guard for cookie-authenticated writes. Browsers say where a request comes from: a
 * same-site label (Sec-Fetch-Site) or an Origin, which must be the host we serve. Session
 * cookies are also SameSite=Lax. Calls from scripts carry neither header.
 */
function assert_same_origin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw forbidden("Cross-site request blocked");

  const origin = req.headers.get("origin");
  if (!origin) return;
  let origin_host: string;
  try {
    origin_host = new URL(origin).host;
  } catch {
    throw forbidden("Invalid origin");
  }
  // APP_URL's host too: a proxy in front may change the Host header.
  const own = [req.headers.get("host"), APP_HOST];
  if (!own.includes(origin_host)) throw forbidden("Cross-site request blocked");
}

const APP_HOST = process.env.APP_URL && URL.canParse(process.env.APP_URL) ? new URL(process.env.APP_URL).host : null;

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

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw bad_request("The address is not valid");
  }
}

/** Builds the API's request handler: every path under `base` is matched against `routes`. */
export function create_router({ base, routes }: { base: string; routes: Route[] }) {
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

      try {
        const params: Record<string, string> = {};
        route.keys.forEach((key, i) => (params[key] = decode(match[i + 1])));
        const ctx: HandlerContext = { req, params, query: url.searchParams, user: null };
        assert_allowed_host(req);
        if (method !== "GET") assert_same_origin(req);
        if (route.auth !== "public") ctx.user = await get_session_user(req);

        if (route.auth === "user") {
          if (!ctx.user) throw unauthorized();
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
