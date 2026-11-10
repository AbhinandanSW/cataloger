"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthCard } from "@/components/AuthCard/AuthCard";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { TextField } from "@/components/TextField/TextField";
import { resolveHome } from "@/hooks/useAuth";
import { meKey } from "@/hooks/useMe";
import { apiFetch } from "@/utils/apiClient";
import styles from "../forgot-password/page.module.css";

export default function ResetPasswordPage() {
  return (
    <>
      <title>Choose a new password · Flipbook Studio</title>
      {/* useSearchParams needs a Suspense boundary with Cache Components */}
      <Suspense fallback={<AuthCard title="Choose a new password">{null}</AuthCard>}>
        <ResetForm />
      </Suspense>
    </>
  );
}

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const reset = useMutation({
    mutationFn: () => apiFetch<void>("/auth/reset", { method: "POST", body: { token, password } }),
    onSuccess: async () => {
      qc.removeQueries({ queryKey: meKey });
      router.replace(await resolveHome(null));
    },
  });
  const mismatch = repeat.length > 0 && repeat !== password;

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
      <form
        className={styles.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          reset.mutate();
        }}
      >
        <FormError error={reset.error} />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint="At least 8 characters"
          error={password.length > 0 && password.length < 8 ? "Use at least 8 characters" : undefined}
        />
        <TextField
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          error={mismatch ? "The passwords do not match" : undefined}
        />
        <Button type="submit" variant="primary" disabled={password.length < 8 || password !== repeat || reset.isPending}>
          {reset.isPending ? "Saving…" : "Save and sign in"}
        </Button>
      </form>
    </AuthCard>
  );
}
