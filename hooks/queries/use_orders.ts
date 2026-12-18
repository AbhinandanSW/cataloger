"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OrderDetail, OrderListResponse } from "@/types/api";
import type { OrderStatus } from "@/types/enums";
import { api_fetch } from "@/common/api_client";

/** Orders placed from flipbooks (Sales). */
export const order_keys = {
  list: (ws: string, status?: string, q?: string) => ["orders", ws, status ?? "", q ?? ""] as const,
  all: (ws: string) => ["orders", ws] as const,
  one: (id: string) => ["order", id] as const,
};

/** Newest first, 50 per page; new orders show up within half a minute. */
export function useOrders(ws: string, filters: { status?: OrderStatus; q?: string }) {
  return useInfiniteQuery({
    queryKey: order_keys.list(ws, filters.status, filters.q),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (filters.status) params.set("status", filters.status);
      if (filters.q) params.set("q", filters.q);
      if (pageParam) params.set("cursor", pageParam);
      return api_fetch<OrderListResponse>(`/workspaces/${ws}/orders?${params}`);
    },
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useOrder(id: string | null) {
  return useQuery({
    queryKey: order_keys.one(id ?? ""),
    queryFn: () => api_fetch<OrderDetail>(`/orders/${id}`),
    enabled: !!id,
  });
}

export function useUpdateOrder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; status?: OrderStatus; externalId?: string | null; synced?: boolean }) =>
      api_fetch<OrderDetail>(`/orders/${id}`, { method: "PATCH", body }),
    onSuccess: (order) => {
      qc.setQueryData(order_keys.one(order.id), order);
      qc.invalidateQueries({ queryKey: order_keys.all(ws) });
    },
  });
}
