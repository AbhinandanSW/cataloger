import { and, asc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";

/**
 * What search engines and link previews see for public catalogs. SERVER ONLY.
 * Only published catalogs (live or unlisted) are described; live ones without a password
 * are indexed and listed in the sitemap.
 */

/** The site's public address, e.g. https://flipbook.example.com (APP_URL), without a trailing slash. */
export const appUrl = () => process.env.APP_URL?.replace(/\/+$/, "") || null;

/** Makes a URL absolute against APP_URL (link previews need absolute image URLs). */
export function absoluteUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//.test(url)) return url;
  const base = appUrl();
  return base ? `${base}${url.startsWith("/") ? "" : "/"}${url}` : undefined;
}

export type PublicCatalog = {
  name: string;
  workspaceName: string;
  indexable: boolean;
  passwordProtected: boolean;
  coverUrl: string | null;
  publishedAt: Date | null;
  /** Text per page, only for catalogs without a password. */
  pages: { pageNumber: number; text: string }[];
};

const p = schema.publications;
const w = schema.workspaces;

export async function loadPublicCatalog(workspaceSlug: string, slug: string): Promise<PublicCatalog | null> {
  const [row] = await db
    .select({
      id: p.id,
      name: p.name,
      status: p.status,
      passwordHash: p.passwordHash,
      publishedAt: p.publishedAt,
      workspaceName: w.name,
      cover: sql<string | null>`(SELECT s.data#>>'{pages,0,images,md}' FROM publication_snapshots s WHERE s.id = ${p.publishedSnapshotId})`,
    })
    .from(p)
    .innerJoin(w, eq(w.id, p.workspaceId))
    .where(and(eq(w.slug, workspaceSlug), eq(p.slug, slug), inArray(p.status, ["live", "unlisted"]), isNotNull(p.publishedSnapshotId)));
  if (!row) return null;

  const passwordProtected = !!row.passwordHash;
  const pages = passwordProtected
    ? []
    : (
        await db
          .select({ pageNumber: schema.publicationPages.pageNumber, text: schema.publicationPages.text })
          .from(schema.publicationPages)
          .where(and(eq(schema.publicationPages.publicationId, row.id), gt(schema.publicationPages.pageNumber, 0)))
          .orderBy(asc(schema.publicationPages.pageNumber))
      ).flatMap((r) => {
        const text = r.text?.replace(/\s+/g, " ").trim();
        return text ? [{ pageNumber: r.pageNumber, text }] : [];
      });

  return {
    name: row.name,
    workspaceName: row.workspaceName,
    indexable: row.status === "live" && !passwordProtected,
    passwordProtected,
    coverUrl: passwordProtected ? null : row.cover,
    publishedAt: row.publishedAt,
    pages,
  };
}

/** A short description from the first pages' text (about 160 characters). */
export function describe(c: PublicCatalog): string {
  const text = c.pages
    .slice(0, 4)
    .map((x) => x.text)
    .join(" ");
  const base = `${c.name} by ${c.workspaceName}.`;
  if (!text) return `${base} Browse the catalog online.`;
  const room = 160 - base.length - 1;
  return `${base} ${text.length > room ? `${text.slice(0, room - 1).replace(/\s+\S*$/, "")}…` : text}`;
}

/** Every indexable catalog, for the sitemap. */
export async function listIndexableCatalogs() {
  return db
    .select({ workspace: w.slug, slug: p.slug, publishedAt: p.publishedAt, updatedAt: p.updatedAt })
    .from(p)
    .innerJoin(w, eq(w.id, p.workspaceId))
    .where(and(eq(p.status, "live"), isNull(p.passwordHash), isNotNull(p.publishedSnapshotId)))
    .orderBy(asc(w.slug), asc(p.slug))
    .limit(50_000);
}

/** The catalog behind a short link /c/<alias>, if it exists (any status; the reader checks access). */
export async function resolveAlias(alias: string): Promise<{ workspace: string; slug: string } | null> {
  if (!/^[a-z0-9-]{3,60}$/.test(alias)) return null;
  const [row] = await db
    .select({ workspace: schema.workspaces.slug, slug: schema.publications.slug })
    .from(schema.publications)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.publications.workspaceId))
    .where(eq(schema.publications.alias, alias));
  return row ?? null;
}
