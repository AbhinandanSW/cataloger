"use client";

import { useQueries } from "@tanstack/react-query";
import {
  VIEWER_CHUNK_SIZE,
  type ViewerManifest,
  type ViewerPage,
  type ViewerPagesChunk,
} from "@/types/api";
import { apiFetch } from "@/utils/apiClient";
import type { Assets } from "../types";

/**
 * Loads full pages (images + hotspots) in chunks around the current page, cached by React Query.
 */

/**
 * Full pages (images + hotspots) for the given page numbers, fetched in chunks of
 * VIEWER_CHUNK_SIZE and kept in the query cache, so a 1,000-page catalog only downloads
 * what the reader looks at (plus the spreads around it).
 */
export function usePageChunks(m: ViewerManifest, wanted: number[]) {
  const count = m.pages.length;
  const chunks = [
    ...new Set(
      wanted
        .filter((p) => p >= 1 && p <= count)
        .map((p) => Math.floor((p - 1) / VIEWER_CHUNK_SIZE)),
    ),
  ].sort((a, b) => a - b);
  const draft = m.version === null;
  return useQueries({
    queries: chunks.map((c) => ({
      queryKey: [
        "viewer-chunk",
        m.workspace.slug,
        m.publication.slug,
        m.version ?? "draft",
        c,
      ],
      queryFn: () =>
        apiFetch<ViewerPagesChunk>(
          `/v/${m.workspace.slug}/${m.publication.slug}/pages?from=${c * VIEWER_CHUNK_SIZE + 1}&count=${VIEWER_CHUNK_SIZE}${draft ? "&preview=1" : `&v=${m.version}`}`,
        ),
      staleTime: draft ? 30_000 : Infinity,
      gcTime: 10 * 60_000,
    })),
    combine: (results) => {
      const pages = new Map<number, ViewerPage>();
      const assets: Assets = {};
      for (const r of results) {
        for (const p of r.data?.pages ?? []) pages.set(p.pageNumber, p);
        Object.assign(assets, r.data?.assets);
      }
      return {
        pages,
        assets,
        error: results.find((r) => r.error)?.error ?? null,
      };
    },
  });
}
