"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/common/api_client";
import type { FeedPreview, FeedRunSummary, FeedSummary, ProductListItem } from "@/types/api";
import type { FeedSourceType } from "@/types/enums";
import type { FeedFieldMapping } from "@/types/settings";

export const feedKeys = {
  list: (ws: string) => ["feeds", ws] as const,
  one: (id: string) => ["feed", id] as const,
  runs: (id: string) => ["feed", id, "runs"] as const,
  products: (ws: string, q: string, feed?: string, active?: string) => ["products", ws, q, feed, active] as const,
};

/** Polls every 2 s while a sync is queued or running. */
const pollWhileSyncing = (data: FeedSummary | FeedSummary[] | undefined) =>
  (Array.isArray(data) ? data.some((f) => f.syncing) : data?.syncing) ? 2000 : false;

export function useFeeds(ws: string) {
  return useQuery({
    queryKey: feedKeys.list(ws),
    queryFn: () => apiFetch<FeedSummary[]>(`/workspaces/${ws}/feeds`),
    refetchInterval: (q) => pollWhileSyncing(q.state.data),
  });
}

export function useFeed(id: string) {
  return useQuery({
    queryKey: feedKeys.one(id),
    queryFn: () => apiFetch<FeedSummary>(`/feeds/${id}`),
    retry: false,
    refetchInterval: (q) => pollWhileSyncing(q.state.data),
  });
}

export function useFeedRuns(id: string, syncing: boolean) {
  return useQuery({
    queryKey: feedKeys.runs(id),
    queryFn: () => apiFetch<FeedRunSummary[]>(`/feeds/${id}/runs`),
    refetchInterval: syncing ? 2000 : false,
  });
}

export type FeedSourceInput = { sourceType: FeedSourceType; sourceUrl?: string; uploadKey?: string };

export function usePreviewFeed() {
  return useMutation({
    mutationFn: (body: FeedSourceInput | { feedId: string }) => apiFetch<FeedPreview>("/feeds/preview", { method: "POST", body }),
  });
}

export function useCreateFeed(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      body: FeedSourceInput & { name: string; fieldMapping: FeedFieldMapping; currency: string; syncIntervalMinutes: number },
    ) => apiFetch<FeedSummary>(`/workspaces/${ws}/feeds`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: feedKeys.list(ws) }),
  });
}

export function useUpdateFeed(ws: string, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      body: Partial<FeedSourceInput & { name: string; fieldMapping: FeedFieldMapping; currency: string; syncIntervalMinutes: number }>,
    ) => apiFetch<FeedSummary>(`/feeds/${id}`, { method: "PATCH", body }),
    onSuccess: (data) => {
      qc.setQueryData(feedKeys.one(id), data);
      qc.invalidateQueries({ queryKey: feedKeys.list(ws) });
    },
  });
}

export function useSyncFeed(ws: string, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<FeedSummary>(`/feeds/${id}/sync`, { method: "POST" }),
    onSuccess: (data) => {
      qc.setQueryData(feedKeys.one(id), data);
      qc.invalidateQueries({ queryKey: feedKeys.list(ws) });
    },
  });
}

export function useDeleteFeed(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/feeds/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: feedKeys.list(ws) });
      qc.invalidateQueries({ queryKey: ["products", ws] });
    },
  });
}

export function useProducts(
  ws: string,
  { q = "", feed, active = "active", limit = 50 }: { q?: string; feed?: string; active?: "all" | "active" | "inactive"; limit?: number } = {},
  enabled = true,
) {
  const qs = new URLSearchParams({ active, limit: String(limit), ...(q ? { q } : {}), ...(feed ? { feed } : {}) });
  return useQuery({
    queryKey: [...feedKeys.products(ws, q, feed, active), limit],
    queryFn: () => apiFetch<ProductListItem[]>(`/workspaces/${ws}/products?${qs}`),
    enabled,
    placeholderData: (prev) => prev,
  });
}
