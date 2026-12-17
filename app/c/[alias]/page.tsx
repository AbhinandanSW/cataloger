import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ViewerScreen } from "@/screens/viewer";
import { UNAVAILABLE_METADATA, catalogMetadata } from "@/screens/viewer/metadata";
import { loadPublicCatalog, resolveAlias } from "@/server/services/seo";

type Props = { params: Promise<{ alias: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { alias } = await params;
  await connection();
  const target = await resolveAlias(alias);
  const catalog = target && (await loadPublicCatalog(target.workspace, target.slug));
  if (!target || !catalog) return UNAVAILABLE_METADATA;

  // The short link is never indexed itself; the catalog's own address is.
  return catalogMetadata(catalog, { path: `/c/${alias}`, canonicalPath: `/v/${target.workspace}/${target.slug}`, index: false });
}

/** A short link to a catalog: /c/<alias>?page=3 shows the same reader as /v/<workspace>/<slug>. */
export default function Page({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <ShortLinkReader params={params} />
    </Suspense>
  );
}

async function ShortLinkReader({ params }: Props) {
  const { alias } = await params;
  await connection();
  const target = await resolveAlias(alias.toLowerCase());
  if (!target) notFound();
  return <ViewerScreen ws={target.workspace} slug={target.slug} />;
}
