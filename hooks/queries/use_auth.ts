"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api_fetch } from "@/common/api_client";
import type { LoginTwoStepRequired, MeResponse } from "@/types/api";
import { me_key } from "./use_me";

type AuthResult = { user: MeResponse["user"] };

/** Only allow same-site relative paths as a post-login destination. */
export function safe_next(next: string | null | undefined): string | null {
  if (!next) return null;
  try {
    // Parsed the way the browser will: tabs, backslashes and "//" can all turn a path into another site.
    const here = "http://this.invalid";
    const url = new URL(next, here);
    return next.startsWith("/") && url.origin === here ? url.pathname + url.search + url.hash : null;
  } catch {
    return null;
  }
}

/** Where to go after sign-in: ?next=, else first workspace, else onboarding. */
export async function resolve_home(next?: string | null): Promise<string> {
  const target = safe_next(next);
  if (target) return target;
  const me = await api_fetch<MeResponse>("/me");
  return me.workspaces[0] ? `/w/${me.workspaces[0].slug}` : "/onboarding";
}

/** Signs in, or answers { twoStepRequired, challenge } when the account needs a code next. */
export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      api_fetch<AuthResult | LoginTwoStepRequired>("/auth/login", { method: "POST", body }),
    onSuccess: (res) => {
      if ("user" in res) void qc.invalidateQueries({ queryKey: me_key });
    },
  });
}

/** Second step of sign-in: the code from the authenticator app, or a recovery code. */
export function useLoginTwoStep() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { challenge: string; code: string }) =>
      api_fetch<AuthResult>("/auth/login/two-step", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: me_key }),
  });
}

export function useSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; email: string; password: string }) =>
      api_fetch<AuthResult>("/auth/signup", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: me_key }),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => api_fetch<void>("/auth/logout", { method: "POST" }),
    onSettled: () => {
      qc.clear();
      router.replace("/login");
    },
  });
}
