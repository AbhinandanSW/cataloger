"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api_fetch } from "@/common/api_client";
import { upload_file } from "@/common/upload";
import type {
  DetectHotspotsResult,
  DetectOptions,
  EditorPage,
  JobResponse,
  PublicationListResponse,
  PublicationDetail,
  PublicationSummary,
  VersionSummary,
} from "@/types/api";
import type { PublicationLayout, PublicationStatus } from "@/types/enums";
import type { PageOverlays } from "@/types/overlay";
import type { ViewerSettings } from "@/types/settings";
import { folders_key } from "./use_folders";

export type PublicationFilters = { folder?: string; status?: PublicationStatus; q?: string };

export const publication_keys = {
  all: (ws: string) => ["publications", ws] as const,
  list: (ws: string, filters: PublicationFilters) => ["publications", ws, filters] as const,
  one: (id: string) => ["publication", id] as const,
  pages: (id: string) => ["publication", id, "pages"] as const,
  versions: (id: string) => ["publication", id, "versions"] as const,
};

export const is_converting = (p: Pick<PublicationSummary, "processingStatus">) =>
  p.processingStatus === "queued" || p.processingStatus === "processing";

/** Publication list. Polls every 2 s while any item is still converting. */
export function usePublications(ws: string, filters: PublicationFilters = {}) {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
  return useQuery({
    queryKey: publication_keys.list(ws, filters),
    queryFn: () => api_fetch<PublicationListResponse>(`/workspaces/${ws}/publications?${qs}`),
    refetchInterval: (q) => (q.state.data?.items.some(is_converting) ? 2000 : false),
  });
}

export function usePublication(id: string) {
  return useQuery({
    queryKey: publication_keys.one(id),
    queryFn: () => api_fetch<PublicationDetail>(`/publications/${id}`),
    retry: false,
    refetchInterval: (q) => (q.state.data && is_converting(q.state.data) ? 2000 : false),
  });
}

/** Invalidates everything that shows publications after a change. */
function useRefreshPublications(ws: string) {
  const qc = useQueryClient();
  return (id?: string) => {
    qc.invalidateQueries({ queryKey: publication_keys.all(ws) });
    qc.invalidateQueries({ queryKey: folders_key(ws) }); // folder counts
    if (id) qc.invalidateQueries({ queryKey: publication_keys.one(id) });
  };
}

export function useChangePublicationStatus(ws: string) {
  const refresh = useRefreshPublications(ws);
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: PublicationStatus }) =>
      api_fetch<PublicationDetail>(`/publications/${id}/status`, { method: "POST", body: { status } }),
    onSuccess: (_d, v) => refresh(v.id),
  });
}

/** Schedule (or with at: null, cancel) going live / back to draft. */
export function useSchedulePublication(ws: string) {
  const refresh = useRefreshPublications(ws);
  return useMutation({
    mutationFn: ({ id, status, at }: { id: string; status: "live" | "draft"; at: string | null }) =>
      api_fetch<PublicationDetail>(`/publications/${id}/status`, { method: "POST", body: { status, at } }),
    onSuccess: (_d, v) => refresh(v.id),
  });
}

export function useUpdatePublication(ws: string) {
  const refresh = useRefreshPublications(ws);
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; slug?: string; folderId?: string | null; layout?: PublicationLayout; password?: string | null; settings?: ViewerSettings; alias?: string | null }) =>
      api_fetch<PublicationDetail>(`/publications/${id}`, { method: "PATCH", body }),
    onSuccess: (_d, v) => refresh(v.id),
  });
}

export function useDeletePublication(ws: string) {
  const refresh = useRefreshPublications(ws);
  return useMutation({
    mutationFn: (id: string) => api_fetch<void>(`/publications/${id}`, { method: "DELETE" }),
    onSuccess: () => refresh(),
  });
}

export function usePublishPublication(ws: string) {
  const refresh = useRefreshPublications(ws);
  return useMutation({
    mutationFn: (id: string) => api_fetch<PublicationDetail>(`/publications/${id}/publish`, { method: "POST" }),
    onSuccess: (_d, id) => refresh(id),
  });
}

export function useVersions(id: string) {
  return useQuery({
    queryKey: publication_keys.versions(id),
    queryFn: () => api_fetch<VersionSummary[]>(`/publications/${id}/versions`),
  });
}

// ---- upload ------------------------------------------------------------------

export type UploadInput = {
  file: File;
  name: string;
  folderId: string | null;
  layout: PublicationLayout;
  /** null = only the PDF's own links. */
  autoHotspots: DetectOptions | null;
};

/** presign -> PUT file (with progress) -> create publication (conversion is queued). */
export function useUploadPublication(ws: string) {
  const refresh = useRefreshPublications(ws);
  const [progress, set_progress] = useState(0);
  const mutation = useMutation({
    mutationFn: async ({ file, name, folderId, layout, autoHotspots }: UploadInput) => {
      set_progress(0);
      const upload_key = await upload_file(file, "application/pdf", set_progress);
      return api_fetch<PublicationSummary>(`/workspaces/${ws}/publications`, {
        method: "POST",
        body: { name, folderId, layout, uploadKey: upload_key, ...(autoHotspots ? { autoHotspots } : {}) },
      });
    },
    onSuccess: () => refresh(),
  });
  return { ...mutation, progress };
}

// ---- pages (editor) ----------------------------------------------------------

export function usePages(id: string, enabled = true) {
  return useQuery({
    queryKey: publication_keys.pages(id),
    queryFn: () => api_fetch<EditorPage[]>(`/publications/${id}/pages`),
    enabled,
    staleTime: Infinity, // the editor owns this data while open
  });
}

export async function save_overlays(id: string, page_number: number, version: number, overlays: PageOverlays) {
  return api_fetch<{ pageNumber: number; overlaysVersion: number }>(
    `/publications/${id}/pages/${page_number}/overlays`,
    { method: "PUT", body: { version, overlays } },
  );
}

// ---- auto-hotspotting ----------------------------------------------------------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts a hotspots.detect job, waits for it (polling every second) and returns
 * its result plus the reloaded pages. The caller loads the pages into the editor.
 */
export function useDetectHotspots(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (opts: DetectOptions & { pages?: number[] }) => {
      let job = await api_fetch<JobResponse<DetectHotspotsResult>>(`/publications/${id}/hotspots/detect`, { method: "POST", body: opts });
      while (job.status === "queued" || job.status === "running") {
        await sleep(1000);
        job = await api_fetch<JobResponse<DetectHotspotsResult>>(`/publications/${id}/jobs/${job.id}`);
      }
      if (job.status === "failed" || !job.result) throw new Error(job.error ?? "Detection failed. Try again.");
      const pages = await api_fetch<EditorPage[]>(`/publications/${id}/pages`);
      qc.setQueryData(publication_keys.pages(id), pages);
      void qc.invalidateQueries({ queryKey: publication_keys.one(id) });
      return { result: job.result, pages };
    },
  });
}
