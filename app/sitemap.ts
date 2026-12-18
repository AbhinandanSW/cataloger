import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { app_url, list_indexable_catalogs } from "@/server/services/seo";

/** sitemap.xml: the API reference, every live catalog without a password, and each publisher's archive page. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // built per request from the database, never at build time
  const base = app_url();
  if (!base) return [];
  const rows = await list_indexable_catalogs();
  const archives = new Map<string, Date>();
  const entries: MetadataRoute.Sitemap = rows.map((r) => {
    const modified = r.publishedAt ?? r.updatedAt;
    const prev = archives.get(r.workspace);
    if (!prev || prev < modified) archives.set(r.workspace, modified);
    return { url: `${base}/v/${r.workspace}/${r.slug}`, lastModified: modified, changeFrequency: "weekly", priority: 0.8 };
  });
  for (const [ws, modified] of archives) entries.push({ url: `${base}/v/${ws}`, lastModified: modified, changeFrequency: "weekly", priority: 0.5 });
  entries.push({ url: `${base}/docs/api`, changeFrequency: "monthly", priority: 0.3 });
  return entries;
}
