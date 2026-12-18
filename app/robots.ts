import type { MetadataRoute } from "next";
import { app_url } from "@/server/services/seo";

/** robots.txt: public catalogs may be crawled; the studio and API may not. */
export default function robots(): MetadataRoute.Robots {
  const base = app_url();
  return {
    rules: [{ userAgent: "*", allow: ["/v/", "/docs/"], disallow: ["/w/", "/api/", "/account", "/onboarding", "/reset-password"] }],
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
