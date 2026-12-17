"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/common/api_client";
import type { MeResponse } from "@/types/api";

export const meKey = ["me"] as const;

/** Signed-in user + their workspaces. Errors with status 401 when signed out. */
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: () => apiFetch<MeResponse>("/me"),
    retry: false,
  });
}
