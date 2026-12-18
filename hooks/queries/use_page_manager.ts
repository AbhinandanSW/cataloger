"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { DetectOptions, EditorPage, PublicationDetail, PublicationSummary } from "@/types/api";
import type { TocEntry } from "@/types/overlay";
import { api_fetch } from "@/common/api_client";
import { upload_file } from "@/common/upload";
import { useEditorStore } from "@/stores/use_editor_store";
import { folders_key } from "./use_folders";
import { publication_keys } from "./use_publications";

/**
 * Page manager, contents and version actions. Everything that changes pages also
 * forgets the editor's loaded copy, so the editor reloads next time it opens.
 */

function useAfterPageChange(ws: string, id: string) {
  const qc = useQueryClient();
  return (pages?: EditorPage[]) => {
    if (pages) qc.setQueryData(publication_keys.pages(id), pages);
    else void qc.invalidateQueries({ queryKey: publication_keys.pages(id) });
    void qc.invalidateQueries({ queryKey: publication_keys.one(id) });
    void qc.invalidateQueries({ queryKey: publication_keys.all(ws) });
    if (useEditorStore.getState().publicationId === id) useEditorStore.setState({ publicationId: null });
  };
}

/** Save a new page order; pages left out are deleted. */
export function useReorderPages(ws: string, id: string) {
  const after = useAfterPageChange(ws, id);
  return useMutation({
    mutationFn: (order: string[]) => api_fetch<EditorPage[]>(`/publications/${id}/pages/reorder`, { method: "POST", body: { order } }),
    onSuccess: (pages) => after(pages),
  });
}

/** Upload a PDF and either add its pages after `after`, or replace the whole PDF. */
export function usePdfPages(ws: string, id: string) {
  const after = useAfterPageChange(ws, id);
  const [progress, set_progress] = useState(0);
  const mutation = useMutation({
    mutationFn: async (input: { file: File; mode: "insert" | "replace"; after?: number; autoHotspots: DetectOptions | null }) => {
      set_progress(0);
      const upload_key = await upload_file(input.file, "application/pdf", set_progress);
      const detect = input.autoHotspots ? { autoHotspots: input.autoHotspots } : {};
      return input.mode === "insert"
        ? api_fetch<PublicationDetail>(`/publications/${id}/pages/insert`, { method: "POST", body: { uploadKey: upload_key, after: input.after ?? 0, ...detect } })
        : api_fetch<PublicationDetail>(`/publications/${id}/replace-pdf`, { method: "POST", body: { uploadKey: upload_key, ...detect } });
    },
    onSuccess: () => after(),
  });
  return { ...mutation, progress };
}

export function useSaveToc(ws: string, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (toc: TocEntry[]) => api_fetch<PublicationDetail>(`/publications/${id}`, { method: "PATCH", body: { toc } }),
    onSuccess: (pub) => {
      qc.setQueryData(publication_keys.one(id), pub);
      void qc.invalidateQueries({ queryKey: publication_keys.all(ws) });
    },
  });
}

/** Contents from the PDF's own bookmarks (outline), mapped to page numbers. */
export function usePdfOutline(id: string) {
  return useMutation({
    mutationFn: () => api_fetch<TocEntry[]>(`/publications/${id}/outline`),
  });
}

export function useRestoreVersion(ws: string, id: string) {
  const after = useAfterPageChange(ws, id);
  return useMutation({
    mutationFn: (version: number) => api_fetch<PublicationDetail>(`/publications/${id}/versions/${version}/restore`, { method: "POST" }),
    onSuccess: () => after(),
  });
}

export function useImportHotspots(ws: string, id: string) {
  const after = useAfterPageChange(ws, id);
  return useMutation({
    mutationFn: (body: { fromPublicationId: string; mode: "append" | "replace" }) =>
      api_fetch<{ copied: number }>(`/publications/${id}/overlays/import`, { method: "POST", body }),
    onSuccess: () => after(),
  });
}

export function useDuplicatePublication(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; folderId?: string | null }) =>
      api_fetch<PublicationSummary>(`/publications/${id}/duplicate`, { method: "POST", body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: publication_keys.all(ws) });
      void qc.invalidateQueries({ queryKey: folders_key(ws) });
    },
  });
}
