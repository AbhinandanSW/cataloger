"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth_card";
import { FormError, field_errors } from "@/components/form_error";
import { safe_next, useSignup } from "@/hooks/queries/use_auth";
import { Button, TextField } from "@/ui";
import { AuthForm } from "../auth_form";

const MIN_PASSWORD = 8;

export function SignupScreen() {
  // useSearchParams needs a Suspense boundary with Cache Components.
  return (
    <Suspense fallback={<AuthCard title="Create your account">{null}</AuthCard>}>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const router = useRouter();
  const next = safe_next(useSearchParams().get("next"));
  const signup = useSignup();
  const [name, set_name] = useState("");
  const [email, set_email] = useState("");
  const [password, set_password] = useState("");
  const [redirecting, set_redirecting] = useState(false);
  const errors = field_errors(signup.error);
  const too_short = password.length > 0 && password.length < MIN_PASSWORD;
  const busy = signup.isPending || redirecting;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await signup.mutateAsync({ name, email, password });
    set_redirecting(true);
    // New accounts have no workspace yet, unless they came from an invite link.
    router.replace(next ?? "/onboarding");
  };

  return (
    <AuthCard
      title="Create your account"
      subtitle="Turn PDF catalogs into interactive, shoppable flipbooks."
      footer={
        <>
          Already have an account? <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}>Sign in</Link>
        </>
      }
    >
      <AuthForm onSubmit={(event) => submit(event).catch(() => {})}>
        <FormError error={signup.error} />
        <TextField label="Your name" autoComplete="name" required value={name} onChange={(event) => set_name(event.target.value)} error={errors.name} />
        <TextField label="Work email" type="email" autoComplete="email" required value={email} onChange={(event) => set_email(event.target.value)} error={errors.email} />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD}
          value={password}
          onChange={(event) => set_password(event.target.value)}
          error={errors.password ?? (too_short ? "Use at least 8 characters" : undefined)}
          hint="At least 8 characters"
        />
        <Button type="submit" size="lg" variant="primary" disabled={busy || !name || !email || password.length < MIN_PASSWORD} className="mt-1.5">
          {busy ? "Creating account…" : "Create account"}
        </Button>
      </AuthForm>
    </AuthCard>
  );
}
