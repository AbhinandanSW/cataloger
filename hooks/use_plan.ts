"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiKeyAccess, ApiKeySummary, CreatedApiKey } from "@/types/api";
import type { FeatureKey, PlanId, PlanOverrides, PlanResponse } from "@/types/plans";
import { apiFetch } from "@/common/api_client";

export const planKey = (ws: string) => ["plan", ws] as const;
export const apiKeysKey = (ws: string) => ["api-keys", ws] as const;

/** The workspace's plan, limits and usage. */
export function usePlan(ws: string) {
  return useQuery({ queryKey: planKey(ws), queryFn: () => apiFetch<PlanResponse>(`/workspaces/${ws}/plan`) });
}

/** True/false once the plan has loaded; undefined while loading (render nothing extra then). */
export function useHasFeature(ws: string, feature: FeatureKey): boolean | undefined {
  return usePlan(ws).data?.plan.features[feature];
}

/** Platform admins: set the plan and overrides. */
export function useUpdatePlan(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { plan: PlanId; overrides?: PlanOverrides }) => apiFetch<PlanResponse>(`/workspaces/${ws}/plan`, { method: "PUT", body }),
    onSuccess: (res) => qc.setQueryData(planKey(ws), res),
  });
}

export function useApiKeys(ws: string, enabled = true) {
  return useQuery({ queryKey: apiKeysKey(ws), queryFn: () => apiFetch<ApiKeySummary[]>(`/workspaces/${ws}/api-keys`), enabled });
}

export function useCreateApiKey(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; access: ApiKeyAccess }) => apiFetch<CreatedApiKey>(`/workspaces/${ws}/api-keys`, { method: "POST", body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: apiKeysKey(ws) });
      void qc.invalidateQueries({ queryKey: planKey(ws) });
    },
  });
}

export function useRevokeApiKey(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api-keys/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: apiKeysKey(ws) });
      void qc.invalidateQueries({ queryKey: planKey(ws) });
    },
  });
}
