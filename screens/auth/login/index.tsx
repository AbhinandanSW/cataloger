"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth_card";
import { FormError } from "@/components/form_error";
import { resolve_home, useLogin } from "@/hooks/queries/use_auth";
import { Button, TextField } from "@/ui";
import { AuthForm } from "../auth_form";
import { TwoStepForm } from "./two_step_form";

export function LoginScreen() {
  // useSearchParams needs a Suspense boundary with Cache Components.
  return (
    <Suspense fallback={<AuthCard title="Sign in">{null}</AuthCard>}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const login = useLogin();
  const [email, set_email] = useState("");
  const [password, set_password] = useState("");
  const [redirecting, set_redirecting] = useState(false);
  const [challenge, set_challenge] = useState<string | null>(null);
  const busy = login.isPending || redirecting;

  // Every sign-in starts with the studio sidebar collapsed to icons.
  const go_home = async () => {
    try {
      localStorage.setItem("fb_sidebar_collapsed", "1");
    } catch {}
    router.replace(await resolve_home(next));
  };

  // Already signed in: go straight to the studio.
  useEffect(() => {
    let left = false;
    resolve_home(next).then((home) => !left && router.replace(home), () => {});
    return () => {
      left = true;
    };
  }, [next, router]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await login.mutateAsync({ email, password });
    if ("twoStepRequired" in result) return set_challenge(result.challenge);
    set_redirecting(true);
    await go_home();
  };

  if (challenge) {
    return (
      <TwoStepForm
        challenge={challenge}
        onDone={go_home}
        onRestart={() => {
          set_challenge(null);
          set_password("");
          login.reset();
        }}
      />
    );
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Welcome back. Sign in to manage your publications."
      footer={
        <>
          New here? <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}>Create an account</Link>
        </>
      }
    >
      <AuthForm onSubmit={(event) => submit(event).catch(() => {})}>
        <FormError error={login.error} />
        <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(event) => set_email(event.target.value)} />
        <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(event) => set_password(event.target.value)} />
        <Button type="submit" size="lg" variant="primary" disabled={busy || !email || !password} className="mt-1.5">
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <Link href="/forgot-password" className="text-center text-sm text-muted">
          Forgot your password?
        </Link>
      </AuthForm>
    </AuthCard>
  );
}
