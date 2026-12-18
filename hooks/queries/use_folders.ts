"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api_fetch } from "@/common/api_client";
import type { FolderNode } from "@/types/api";
import type { Folder } from "@/types/models";

export const folders_key = (ws: string) => ["folders", ws] as const;

export function useFolders(ws: string) {
  return useQuery({
    queryKey: folders_key(ws),
    queryFn: () => api_fetch<FolderNode[]>(`/workspaces/${ws}/folders`),
  });
}

export function useCreateFolder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; parentId?: string | null }) =>
      api_fetch<Folder>(`/workspaces/${ws}/folders`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: folders_key(ws) }),
  });
}

export function useUpdateFolder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; parentId?: string | null; position?: number }) =>
      api_fetch<Folder>(`/folders/${id}`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: folders_key(ws) }),
  });
}

export function useDeleteFolder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api_fetch<void>(`/folders/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: folders_key(ws) }),
  });
}
