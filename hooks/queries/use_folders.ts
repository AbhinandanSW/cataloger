"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/common/api_client";
import type { FolderNode } from "@/types/api";
import type { Folder } from "@/types/models";

export const foldersKey = (ws: string) => ["folders", ws] as const;

export function useFolders(ws: string) {
  return useQuery({
    queryKey: foldersKey(ws),
    queryFn: () => apiFetch<FolderNode[]>(`/workspaces/${ws}/folders`),
  });
}

export function useCreateFolder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; parentId?: string | null }) =>
      apiFetch<Folder>(`/workspaces/${ws}/folders`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: foldersKey(ws) }),
  });
}

export function useUpdateFolder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; parentId?: string | null; position?: number }) =>
      apiFetch<Folder>(`/folders/${id}`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: foldersKey(ws) }),
  });
}

export function useDeleteFolder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/folders/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: foldersKey(ws) }),
  });
}
