import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { absoluteUrl, appUrl, describe, loadPublicCatalog } from "@/server/services/seo";
import { ViewerClient } from "./ViewerClient";
import styles from "./page.module.css";

type Props = { params: Promise<{ workspace: string; slug: string }> };

/** Title, description and link preview (Open Graph) for a published catalog. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspace, slug } = await params;
  await connection(); // read from the database per request, never while prerendering
  const c = await loadPublicCatalog(workspace, slug);
  if (!c) return { title: "Flipbook", robots: { index: false, follow: false } };

  const title = `${c.name} · ${c.workspaceName}`;
  const description = describe(c);
  const base = appUrl();
  const url = base ? `${base}/v/${workspace}/${slug}` : undefined;
  const image = absoluteUrl(c.coverUrl);
  return {
    title,
    description: c.passwordProtected ? `${c.name} by ${c.workspaceName}. This catalog is protected with a password.` : description,
    alternates: url ? { canonical: url } : undefined,
    robots: c.indexable ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      type: "website",
      title,
      description,
      siteName: c.workspaceName,
      ...(url ? { url } : {}),
      ...(image ? { images: [{ url: image, alt: `Cover of ${c.name}` }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image ? { images: [image] } : {}) },
  };
}

/** Public flipbook: /v/[workspace]/[slug]?page=3 */
export default function ViewerPage({ params }: Props) {
  return (
    <div className={styles.page}>
      <Suspense fallback={null}>
        <ViewerClient />
      </Suspense>
      <Suspense fallback={null}>
        <CatalogText params={params} />
      </Suspense>
    </div>
  );
}

/**
 * The catalog's text, page by page: what screen readers and search engines read, since the
 * reader itself shows pages as images. Visually hidden.
 */
async function CatalogText({ params }: Props) {
  const { workspace, slug } = await params;
  await connection(); // read from the database per request, never while prerendering
  const c = await loadPublicCatalog(workspace, slug);
  if (!c || c.pages.length === 0) return null;
  return (
    <article className={styles.srOnly} aria-label={`Text of ${c.name}`}>
      <h1>{c.name}</h1>
      <p>By {c.workspaceName}</p>
      {limitText(c.pages, 100_000).map((page) => (
        <section key={page.pageNumber}>
          <h2>
            <a href={`?page=${page.pageNumber}`}>Page {page.pageNumber}</a>
          </h2>
          <p>{page.text}</p>
        </section>
      ))}
    </article>
  );
}

/** Pages until `max` characters in total (the last one cut short). */
function limitText(pages: { pageNumber: number; text: string }[], max: number) {
  const out: typeof pages = [];
  let left = max;
  for (const p of pages) {
    if (left <= 0) break;
    out.push({ pageNumber: p.pageNumber, text: p.text.slice(0, left) });
    left -= p.text.length;
  }
  return out;
}
