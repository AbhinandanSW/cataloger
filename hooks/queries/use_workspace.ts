"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api_fetch } from "@/common/api_client";
import type { MemberResponse, WorkspaceResponse } from "@/types/api";
import type { ViewerSettings } from "@/types/settings";
import type { WorkspaceRole } from "@/types/enums";
import { me_key } from "./use_me";

export const workspace_key = (ws: string) => ["workspace", ws] as const;
export const members_key = (ws: string) => ["workspace", ws, "members"] as const;

export function useWorkspace(ws: string) {
  return useQuery({
    queryKey: workspace_key(ws),
    queryFn: () => api_fetch<WorkspaceResponse>(`/workspaces/${ws}`),
    retry: false,
  });
}

export function useCreateWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; slug?: string }) =>
      api_fetch<WorkspaceResponse>("/workspaces", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: me_key }),
  });
}

export function useUpdateWorkspace(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name?: string; settings?: ViewerSettings; settingsMode?: "merge" | "replace" }) =>
      api_fetch<WorkspaceResponse>(`/workspaces/${ws}`, { method: "PATCH", body }),
    onSuccess: (data) => {
      qc.setQueryData(workspace_key(ws), data);
      qc.invalidateQueries({ queryKey: me_key });
    },
  });
}

export function useMembers(ws: string) {
  return useQuery({
    queryKey: members_key(ws),
    queryFn: () => api_fetch<MemberResponse[]>(`/workspaces/${ws}/members`),
  });
}

export function useInviteMember(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; role: Exclude<WorkspaceRole, "owner"> }) =>
      api_fetch<MemberResponse>(`/workspaces/${ws}/members`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: members_key(ws) }),
  });
}

export function useUpdateMemberRole(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Exclude<WorkspaceRole, "owner"> }) =>
      api_fetch<MemberResponse>(`/workspaces/${ws}/members/${userId}`, { method: "PATCH", body: { role } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: members_key(ws) }),
  });
}

export function useRemoveMember(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (user_id: string) => api_fetch<void>(`/workspaces/${ws}/members/${user_id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: members_key(ws) }),
  });
}
