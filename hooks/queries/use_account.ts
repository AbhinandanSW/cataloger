import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api_fetch } from "@/common/api_client";
import type { MeResponse, TwoStepSetup, TwoStepStatus } from "@/types/api";
import { me_key } from "./use_me";

/** The signed-in user's own settings: name, password, two-step login. */

const two_step_key = [...me_key, "two-step"] as const;

export function useUpdateProfile() {
  const query_client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api_fetch<{ user: MeResponse["user"] }>("/me", { method: "PATCH", body: { name } }),
    onSuccess: ({ user }) => query_client.setQueryData<MeResponse>(me_key, (old) => (old ? { ...old, user } : old)),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) => api_fetch<void>("/me/password", { method: "POST", body: input }),
  });
}

export function useTwoStepStatus() {
  return useQuery({ queryKey: two_step_key, queryFn: () => api_fetch<TwoStepStatus>("/me/two-step") });
}

/** Creates a secret and its QR code; nothing changes until a code confirms it. */
export function useStartTwoStep() {
  return useMutation({ mutationFn: (password: string) => api_fetch<TwoStepSetup>("/me/two-step/setup", { method: "POST", body: { password } }) });
}

export function useEnableTwoStep() {
  const query_client = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api_fetch<{ recoveryCodes: string[] }>("/me/two-step/enable", { method: "POST", body: { code } }),
    onSuccess: () => query_client.invalidateQueries({ queryKey: two_step_key }),
  });
}

export function useDisableTwoStep() {
  const query_client = useQueryClient();
  return useMutation({
    mutationFn: (body: { password: string; code: string }) => api_fetch<void>("/me/two-step/disable", { method: "POST", body }),
    onSuccess: () => query_client.invalidateQueries({ queryKey: two_step_key }),
  });
}
