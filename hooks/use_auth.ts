"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/common/api_client";
import type { LoginTwoStepRequired, MeResponse } from "@/types/api";
import { meKey } from "./use_me";

type AuthResult = { user: MeResponse["user"] };

/** Only allow same-site relative paths as a post-login destination. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return next;
}

/** Where to go after sign-in: ?next=, else first workspace, else onboarding. */
export async function resolveHome(next?: string | null): Promise<string> {
  const target = safeNext(next);
  if (target) return target;
  const me = await apiFetch<MeResponse>("/me");
  return me.workspaces[0] ? `/w/${me.workspaces[0].slug}` : "/onboarding";
}

/** Signs in, or answers { twoStepRequired, challenge } when the account needs a code next. */
export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      apiFetch<AuthResult | LoginTwoStepRequired>("/auth/login", { method: "POST", body }),
    onSuccess: (res) => {
      if ("user" in res) void qc.invalidateQueries({ queryKey: meKey });
    },
  });
}

/** Second step of sign-in: the code from the authenticator app, or a recovery code. */
export function useLoginTwoStep() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { challenge: string; code: string }) =>
      apiFetch<AuthResult>("/auth/login/two-step", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: meKey }),
  });
}

export function useSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; email: string; password: string }) =>
      apiFetch<AuthResult>("/auth/signup", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: meKey }),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => apiFetch<void>("/auth/logout", { method: "POST" }),
    onSettled: () => {
      qc.clear();
      router.replace("/login");
    },
  });
}
