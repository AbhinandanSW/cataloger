import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/common/api_client";
import type { MeResponse, TwoStepSetup, TwoStepStatus } from "@/types/api";
import { meKey } from "./use_me";

/** The signed-in user's own settings: name, password, two-step login. */

const twoStepKey = [...meKey, "two-step"] as const;

export function useUpdateProfile() {
  const query_client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => apiFetch<{ user: MeResponse["user"] }>("/me", { method: "PATCH", body: { name } }),
    onSuccess: ({ user }) => query_client.setQueryData<MeResponse>(meKey, (old) => (old ? { ...old, user } : old)),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) => apiFetch<void>("/me/password", { method: "POST", body: input }),
  });
}

export function useTwoStepStatus() {
  return useQuery({ queryKey: twoStepKey, queryFn: () => apiFetch<TwoStepStatus>("/me/two-step") });
}

/** Creates a secret and its QR code; nothing changes until a code confirms it. */
export function useStartTwoStep() {
  return useMutation({ mutationFn: () => apiFetch<TwoStepSetup>("/me/two-step/setup", { method: "POST" }) });
}

export function useEnableTwoStep() {
  const query_client = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => apiFetch<{ recoveryCodes: string[] }>("/me/two-step/enable", { method: "POST", body: { code } }),
    onSuccess: () => query_client.invalidateQueries({ queryKey: twoStepKey }),
  });
}

export function useDisableTwoStep() {
  const query_client = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => apiFetch<void>("/me/two-step/disable", { method: "POST", body: { password } }),
    onSuccess: () => query_client.invalidateQueries({ queryKey: twoStepKey }),
  });
}
