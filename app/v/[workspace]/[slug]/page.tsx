import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CatalogText } from "@/screens/viewer/catalog_text";
import { ViewerScreen } from "@/screens/viewer";
import { UNAVAILABLE_METADATA, catalog_metadata } from "@/screens/viewer/metadata";
import { load_public_catalog } from "@/server/services/seo";

type Props = { params: Promise<{ workspace: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspace, slug } = await params;
  // Read from the database per request, never while prerendering.
  await connection();
  const catalog = await load_public_catalog(workspace, slug);
  if (!catalog) return UNAVAILABLE_METADATA;

  const path = `/v/${workspace}/${slug}`;
  return catalog_metadata(catalog, { path, canonicalPath: path, index: catalog.indexable });
}

/** A published catalog: /v/<workspace>/<slug>?page=3 */
export default function Page({ params }: Props) {
  return (
    <>
      <Suspense fallback={null}>
        <ViewerScreen />
      </Suspense>
      <Suspense fallback={null}>
        <CatalogTextFor params={params} />
      </Suspense>
    </>
  );
}

/** Reads the address inside Suspense, so the rest of the page can render without waiting on it. */
async function CatalogTextFor({ params }: Props) {
  const { workspace, slug } = await params;
  return <CatalogText workspace={workspace} slug={slug} />;
}
