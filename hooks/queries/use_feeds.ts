"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api_fetch } from "@/common/api_client";
import type { FeedPreview, FeedRunSummary, FeedSummary, ProductListItem } from "@/types/api";
import type { FeedSourceType } from "@/types/enums";
import type { FeedFieldMapping } from "@/types/settings";

export const feed_keys = {
  list: (ws: string) => ["feeds", ws] as const,
  one: (id: string) => ["feed", id] as const,
  runs: (id: string) => ["feed", id, "runs"] as const,
  products: (ws: string, q: string, feed?: string, active?: string) => ["products", ws, q, feed, active] as const,
};

/** Polls every 2 s while a sync is queued or running. */
const poll_while_syncing = (data: FeedSummary | FeedSummary[] | undefined) =>
  (Array.isArray(data) ? data.some((f) => f.syncing) : data?.syncing) ? 2000 : false;

export function useFeeds(ws: string) {
  return useQuery({
    queryKey: feed_keys.list(ws),
    queryFn: () => api_fetch<FeedSummary[]>(`/workspaces/${ws}/feeds`),
    refetchInterval: (q) => poll_while_syncing(q.state.data),
  });
}

export function useFeed(id: string) {
  return useQuery({
    queryKey: feed_keys.one(id),
    queryFn: () => api_fetch<FeedSummary>(`/feeds/${id}`),
    retry: false,
    refetchInterval: (q) => poll_while_syncing(q.state.data),
  });
}

export function useFeedRuns(id: string, syncing: boolean) {
  return useQuery({
    queryKey: feed_keys.runs(id),
    queryFn: () => api_fetch<FeedRunSummary[]>(`/feeds/${id}/runs`),
    refetchInterval: syncing ? 2000 : false,
  });
}

export type FeedSourceInput = { sourceType: FeedSourceType; sourceUrl?: string; uploadKey?: string };

export function usePreviewFeed() {
  return useMutation({
    mutationFn: (body: FeedSourceInput | { feedId: string }) => api_fetch<FeedPreview>("/feeds/preview", { method: "POST", body }),
  });
}

export function useCreateFeed(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      body: FeedSourceInput & { name: string; fieldMapping: FeedFieldMapping; currency: string; syncIntervalMinutes: number },
    ) => api_fetch<FeedSummary>(`/workspaces/${ws}/feeds`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: feed_keys.list(ws) }),
  });
}

export function useUpdateFeed(ws: string, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      body: Partial<FeedSourceInput & { name: string; fieldMapping: FeedFieldMapping; currency: string; syncIntervalMinutes: number }>,
    ) => api_fetch<FeedSummary>(`/feeds/${id}`, { method: "PATCH", body }),
    onSuccess: (data) => {
      qc.setQueryData(feed_keys.one(id), data);
      qc.invalidateQueries({ queryKey: feed_keys.list(ws) });
    },
  });
}

export function useSyncFeed(ws: string, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api_fetch<FeedSummary>(`/feeds/${id}/sync`, { method: "POST" }),
    onSuccess: (data) => {
      qc.setQueryData(feed_keys.one(id), data);
      qc.invalidateQueries({ queryKey: feed_keys.list(ws) });
    },
  });
}

export function useDeleteFeed(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api_fetch<void>(`/feeds/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: feed_keys.list(ws) });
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
    queryKey: [...feed_keys.products(ws, q, feed, active), limit],
    queryFn: () => api_fetch<ProductListItem[]>(`/workspaces/${ws}/products?${qs}`),
    enabled,
    placeholderData: (prev) => prev,
  });
}
