import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/common/session";

/**
 * Optimistic auth gate: Studio pages need a session cookie. The real check
 * (is the session valid?) happens in the API; an expired cookie gets a 401
 * there and the page sends the user to /login.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/w/:path*", "/onboarding", "/account"],
};
