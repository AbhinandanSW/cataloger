"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthCard } from "@/components/auth_card";
import { FormError } from "@/components/form_error";
import { api_fetch } from "@/common/api_client";
import { resolve_home } from "@/hooks/queries/use_auth";
import { me_key } from "@/hooks/queries/use_me";
import { Button, TextField } from "@/ui";
import { AuthForm } from "../auth_form";

export function ResetPasswordScreen() {
  // useSearchParams needs a Suspense boundary with Cache Components.
  return (
    <Suspense fallback={<AuthCard title="Choose a new password">{null}</AuthCard>}>
      <ResetForm />
    </Suspense>
  );
}

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const query_client = useQueryClient();
  const [password, set_password] = useState("");
  const [repeat, set_repeat] = useState("");
  const reset = useMutation({
    mutationFn: () => api_fetch<{ signInRequired?: boolean }>("/auth/reset", { method: "POST", body: { token, password } }),
    onSuccess: async (res) => {
      // The session changed: forget the old user.
      query_client.removeQueries({ queryKey: me_key });
      // Accounts with two-step sign-in sign in again with the new password and a code.
      if (res?.signInRequired) router.replace("/login");
      else router.replace(await resolve_home(null));
    },
  });

  if (!token) {
    return (
      <AuthCard title="Link incomplete" subtitle="Open the link from the email again, or ask for a new one.">
        <Link href="/forgot-password">Ask for a new link</Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      subtitle="After saving you are signed in here, and signed out everywhere else."
      footer={
        <>
          Link expired? <Link href="/forgot-password">Ask for a new one</Link>
        </>
      }
    >
      <AuthForm
        onSubmit={(event) => {
          event.preventDefault();
          reset.mutate();
        }}
      >
        <FormError error={reset.error} />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => set_password(event.target.value)}
          hint="At least 8 characters"
          error={password.length > 0 && password.length < 8 ? "Use at least 8 characters" : undefined}
        />
        <TextField
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(event) => set_repeat(event.target.value)}
          error={repeat.length > 0 && repeat !== password ? "The passwords do not match" : undefined}
        />
        <Button type="submit" size="lg" variant="primary" disabled={password.length < 8 || password !== repeat || reset.isPending} className="mt-1.5">
          {reset.isPending ? "Saving…" : "Save and sign in"}
        </Button>
      </AuthForm>
    </AuthCard>
  );
}
