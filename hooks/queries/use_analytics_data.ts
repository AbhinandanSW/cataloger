"use client";

import { useQuery } from "@tanstack/react-query";
import { api_fetch } from "@/common/api_client";
import type { PublicationAnalytics, WorkspaceAnalytics } from "@/types/api";

export const RANGE_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

/** "YYYY-MM-DD" range ending today, `days` long. */
export function last_days(days: number) {
  const to = new Date();
  const from = new Date(to.getTime() - (days - 1) * 86_400_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(from), to: iso(to) };
}

export function usePublicationAnalytics(id: string, days: number) {
  const { from, to } = last_days(days);
  return useQuery({
    queryKey: ["analytics", "publication", id, from, to],
    queryFn: () => api_fetch<PublicationAnalytics>(`/publications/${id}/analytics?from=${from}&to=${to}`),
    placeholderData: (prev) => prev,
  });
}

export function useWorkspaceAnalytics(ws: string, days: number) {
  const { from, to } = last_days(days);
  return useQuery({
    queryKey: ["analytics", "workspace", ws, from, to],
    queryFn: () => api_fetch<WorkspaceAnalytics>(`/workspaces/${ws}/analytics?from=${from}&to=${to}`),
    placeholderData: (prev) => prev,
  });
}
