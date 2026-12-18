"use client";

import { useQueries } from "@tanstack/react-query";
import { api_fetch } from "@/common/api_client";
import { VIEWER_CHUNK_SIZE, type ViewerManifest, type ViewerPage, type ViewerPagesChunk } from "@/types/api";
import type { Assets } from "../types";

/**
 * Full pages (images and hotspots) for the given page numbers, fetched in chunks of
 * VIEWER_CHUNK_SIZE and kept in the query cache. A 1,000-page catalog only downloads what the
 * reader looks at, plus the spreads around it.
 */
export function usePageChunks(manifest: ViewerManifest, wanted: number[]) {
  const { workspace, publication, version } = manifest;
  const page_count = manifest.pages.length;
  const draft = version === null;

  const chunks = [...new Set(wanted.filter((page) => page >= 1 && page <= page_count).map((page) => Math.floor((page - 1) / VIEWER_CHUNK_SIZE)))].sort((a, b) => a - b);

  return useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: ["viewer-chunk", workspace.slug, publication.slug, version ?? "draft", chunk],
      queryFn: () =>
        api_fetch<ViewerPagesChunk>(
          `/v/${workspace.slug}/${publication.slug}/pages?from=${chunk * VIEWER_CHUNK_SIZE + 1}&count=${VIEWER_CHUNK_SIZE}${draft ? "&preview=1" : `&v=${version}`}`,
        ),
      // A published version never changes; a draft may be edited meanwhile.
      staleTime: draft ? 30_000 : Infinity,
      gcTime: 10 * 60_000,
    })),
    combine: (results) => {
      const pages = new Map<number, ViewerPage>();
      const assets: Assets = {};
      for (const result of results) {
        for (const page of result.data?.pages ?? []) pages.set(page.pageNumber, page);
        Object.assign(assets, result.data?.assets);
      }
      return { pages, assets, error: results.find((result) => result.error)?.error ?? null };
    },
  });
}
