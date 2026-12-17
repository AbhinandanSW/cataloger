import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { absoluteUrl, appUrl, describe, loadPublicCatalog, resolveAlias } from "@/server/services/seo";
import { ViewerClient } from "../../v/[workspace]/[slug]/ViewerClient";
import styles from "../../v/[workspace]/[slug]/page.module.css";

type Props = { params: Promise<{ alias: string }> };

/** Link preview for a short link; the canonical address stays /v/<workspace>/<slug>. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { alias } = await params;
  await connection();
  const target = await resolveAlias(alias);
  const c = target ? await loadPublicCatalog(target.workspace, target.slug) : null;
  if (!target || !c) return { title: "Flipbook", robots: { index: false, follow: false } };
  const title = `${c.name} · ${c.workspaceName}`;
  const description = describe(c);
  const base = appUrl();
  const image = absoluteUrl(c.coverUrl);
  return {
    title,
    description,
    alternates: base ? { canonical: `${base}/v/${target.workspace}/${target.slug}` } : undefined,
    robots: { index: false, follow: true },
    openGraph: {
      type: "website",
      title,
      description,
      siteName: c.workspaceName,
      ...(base ? { url: `${base}/c/${alias}` } : {}),
      ...(image ? { images: [{ url: image, alt: `Cover of ${c.name}` }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image ? { images: [image] } : {}) },
  };
}

/** Short public link to a catalog: /c/<alias>?page=3 shows the same reader as /v/<workspace>/<slug>. */
export default function ShortLinkPage({ params }: Props) {
  return (
    <div className={styles.page}>
      <Suspense fallback={null}>
        <ShortLinkReader params={params} />
      </Suspense>
    </div>
  );
}

async function ShortLinkReader({ params }: Props) {
  const { alias } = await params;
  await connection(); // read from the database per request
  const target = await resolveAlias(alias.toLowerCase());
  if (!target) notFound();
  return <ViewerClient ws={target.workspace} slug={target.slug} />;
}
