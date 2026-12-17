import type { Metadata } from "next";
import { absoluteUrl, appUrl, describe, type PublicCatalog } from "@/server/services/seo";

/** For a catalog that is not public: no title worth showing, kept out of search results. */
export const UNAVAILABLE_METADATA: Metadata = { title: "Flipbook", robots: { index: false, follow: false } };

type Options = {
  /** Path of the page being described, e.g. /c/autumn. */
  path: string;
  /** Path search engines should index, e.g. /v/northwind/autumn. */
  canonicalPath: string;
  index: boolean;
};

/** Title, description and link preview (Open Graph, Twitter) for a published catalog. */
export function catalogMetadata(catalog: PublicCatalog, { path, canonicalPath, index }: Options): Metadata {
  const title = `${catalog.name} · ${catalog.workspaceName}`;
  const description = catalog.passwordProtected ? `${catalog.name} by ${catalog.workspaceName}. This catalog is protected with a password.` : describe(catalog);
  const base = appUrl();
  const image = absoluteUrl(catalog.coverUrl);

  return {
    title,
    description,
    alternates: base ? { canonical: `${base}${canonicalPath}` } : undefined,
    robots: { index, follow: true },
    openGraph: {
      type: "website",
      title,
      description,
      siteName: catalog.workspaceName,
      ...(base && { url: `${base}${path}` }),
      ...(image && { images: [{ url: image, alt: `Cover of ${catalog.name}` }] }),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image && { images: [image] }) },
  };
}
