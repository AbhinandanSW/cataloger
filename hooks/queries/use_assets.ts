"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { AssetItem } from "@/types/api";
import type { UploadContentType } from "@/types/enums";
import { api_fetch } from "@/common/api_client";
import { upload_file } from "@/common/upload";

export const assets_key = (ws: string) => ["assets", ws] as const;

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";
export const VIDEO_ACCEPT = "video/mp4";

/** Media library list, optionally only images or videos and filtered by name. */
export function useAssets(ws: string, filter: { kind?: "image" | "video"; q?: string } = {}) {
  const qs = new URLSearchParams(Object.entries(filter).filter(([, v]) => v) as [string, string][]);
  return useQuery({
    queryKey: [...assets_key(ws), filter],
    queryFn: () => api_fetch<AssetItem[]>(`/workspaces/${ws}/assets?${qs}`),
    placeholderData: keepPreviousData,
  });
}

/** The upload content type for a picked file, or null when the library does not take it. */
export function asset_content_type(file: File): UploadContentType | null {
  const t = file.type || (/\.mp4$/i.test(file.name) ? "video/mp4" : /\.jpe?g$/i.test(file.name) ? "image/jpeg" : /\.png$/i.test(file.name) ? "image/png" : /\.webp$/i.test(file.name) ? "image/webp" : "");
  return t === "image/png" || t === "image/jpeg" || t === "image/webp" || t === "video/mp4" ? t : null;
}

/** Uploads several files one after another; progress is for the whole batch (0..1). */
export function useUploadAssets(ws: string) {
  const qc = useQueryClient();
  const [progress, set_progress] = useState(0);
  const mutation = useMutation({
    mutationFn: async (files: File[]) => {
      const created: AssetItem[] = [];
      set_progress(0);
      for (const [i, file] of files.entries()) {
        const type = asset_content_type(file);
        if (!type) throw new Error(`${file.name}: only PNG, JPEG, WebP images and MP4 videos can be added`);
        const upload_key = await upload_file(file, type, (f) => set_progress((i + f) / files.length));
        created.push(await api_fetch<AssetItem>(`/workspaces/${ws}/assets`, { method: "POST", body: { uploadKey: upload_key } }));
      }
      return created;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: assets_key(ws) }),
  });
  return { ...mutation, progress };
}

export function useRenameAsset(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fileName }: { id: string; fileName: string }) => api_fetch<AssetItem>(`/assets/${id}`, { method: "PATCH", body: { fileName } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: assets_key(ws) }),
  });
}

export function useDeleteAsset(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api_fetch<void>(`/assets/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: assets_key(ws) }),
  });
}
