"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OrderDetail, OrderListResponse } from "@/types/api";
import type { OrderStatus } from "@/types/enums";
import { apiFetch } from "@/common/api_client";

/** Orders placed from flipbooks (Sales). */
export const orderKeys = {
  list: (ws: string, status?: string, q?: string) => ["orders", ws, status ?? "", q ?? ""] as const,
  all: (ws: string) => ["orders", ws] as const,
  one: (id: string) => ["order", id] as const,
};

/** Newest first, 50 per page; new orders show up within half a minute. */
export function useOrders(ws: string, filters: { status?: OrderStatus; q?: string }) {
  return useInfiniteQuery({
    queryKey: orderKeys.list(ws, filters.status, filters.q),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (filters.status) params.set("status", filters.status);
      if (filters.q) params.set("q", filters.q);
      if (pageParam) params.set("cursor", pageParam);
      return apiFetch<OrderListResponse>(`/workspaces/${ws}/orders?${params}`);
    },
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useOrder(id: string | null) {
  return useQuery({
    queryKey: orderKeys.one(id ?? ""),
    queryFn: () => apiFetch<OrderDetail>(`/orders/${id}`),
    enabled: !!id,
  });
}

export function useUpdateOrder(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; status?: OrderStatus; externalId?: string | null; synced?: boolean }) =>
      apiFetch<OrderDetail>(`/orders/${id}`, { method: "PATCH", body }),
    onSuccess: (order) => {
      qc.setQueryData(orderKeys.one(order.id), order);
      qc.invalidateQueries({ queryKey: orderKeys.all(ws) });
    },
  });
}
