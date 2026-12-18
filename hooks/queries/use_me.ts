"use client";

import { useQuery } from "@tanstack/react-query";
import { api_fetch } from "@/common/api_client";
import type { MeResponse } from "@/types/api";

export const me_key = ["me"] as const;

/** Signed-in user + their workspaces. Errors with status 401 when signed out. */
export function useMe() {
  return useQuery({
    queryKey: me_key,
    queryFn: () => api_fetch<MeResponse>("/me"),
    retry: false,
  });
}
