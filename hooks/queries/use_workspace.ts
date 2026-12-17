"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/common/api_client";
import type { MemberResponse, WorkspaceResponse } from "@/types/api";
import type { ViewerSettings } from "@/types/settings";
import type { WorkspaceRole } from "@/types/enums";
import { meKey } from "./use_me";

export const workspaceKey = (ws: string) => ["workspace", ws] as const;
export const membersKey = (ws: string) => ["workspace", ws, "members"] as const;

export function useWorkspace(ws: string) {
  return useQuery({
    queryKey: workspaceKey(ws),
    queryFn: () => apiFetch<WorkspaceResponse>(`/workspaces/${ws}`),
    retry: false,
  });
}

export function useCreateWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; slug?: string }) =>
      apiFetch<WorkspaceResponse>("/workspaces", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: meKey }),
  });
}

export function useUpdateWorkspace(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name?: string; settings?: ViewerSettings; settingsMode?: "merge" | "replace" }) =>
      apiFetch<WorkspaceResponse>(`/workspaces/${ws}`, { method: "PATCH", body }),
    onSuccess: (data) => {
      qc.setQueryData(workspaceKey(ws), data);
      qc.invalidateQueries({ queryKey: meKey });
    },
  });
}

export function useMembers(ws: string) {
  return useQuery({
    queryKey: membersKey(ws),
    queryFn: () => apiFetch<MemberResponse[]>(`/workspaces/${ws}/members`),
  });
}

export function useInviteMember(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; role: Exclude<WorkspaceRole, "owner"> }) =>
      apiFetch<MemberResponse>(`/workspaces/${ws}/members`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: membersKey(ws) }),
  });
}

export function useUpdateMemberRole(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Exclude<WorkspaceRole, "owner"> }) =>
      apiFetch<MemberResponse>(`/workspaces/${ws}/members/${userId}`, { method: "PATCH", body: { role } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: membersKey(ws) }),
  });
}

export function useRemoveMember(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => apiFetch<void>(`/workspaces/${ws}/members/${userId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: membersKey(ws) }),
  });
}
