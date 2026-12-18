import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ViewerScreen } from "@/screens/viewer";
import { UNAVAILABLE_METADATA, catalog_metadata } from "@/screens/viewer/metadata";
import { load_public_catalog, resolve_alias } from "@/server/services/seo";

type Props = { params: Promise<{ alias: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { alias } = await params;
  await connection();
  const target = await resolve_alias(alias);
  const catalog = target && (await load_public_catalog(target.workspace, target.slug));
  if (!target || !catalog) return UNAVAILABLE_METADATA;

  // The short link is never indexed itself; the catalog's own address is.
  return catalog_metadata(catalog, { path: `/c/${alias}`, canonicalPath: `/v/${target.workspace}/${target.slug}`, index: false });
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
  const target = await resolve_alias(alias.toLowerCase());
  if (!target) notFound();
  return <ViewerScreen ws={target.workspace} slug={target.slug} />;
}
