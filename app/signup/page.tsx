"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCard } from "@/components/AuthCard/AuthCard";
import { Button } from "@/components/Button/Button";
import { FormError, fieldErrors } from "@/components/FormError/FormError";
import { TextField } from "@/components/TextField/TextField";
import { safeNext, useSignup } from "@/hooks/useAuth";
import styles from "./page.module.css";

export default function SignupPage() {
  return (
    <>
      <title>Create account · Flipbook Studio</title>
      <Suspense fallback={<AuthCard title="Create your account">{null}</AuthCard>}>
        <SignupForm />
      </Suspense>
    </>
  );
}

function SignupForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const signup = useSignup();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [redirecting, setRedirecting] = useState(false);
  const errors = fieldErrors(signup.error);
  const tooShort = password.length > 0 && password.length < 8;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await signup.mutateAsync({ name, email, password });
    setRedirecting(true);
    // New accounts have no workspace yet, unless they were invited via a link.
    router.replace(next ?? "/onboarding");
  }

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
      <form className={styles.form} onSubmit={(e) => onSubmit(e).catch(() => {})} noValidate>
        <FormError error={signup.error} />
        <TextField
          label="Your name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
        <TextField
          label="Work email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password ?? (tooShort ? "Use at least 8 characters" : undefined)}
          hint="At least 8 characters"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={signup.isPending || redirecting || !name || !email || password.length < 8}
        >
          {signup.isPending || redirecting ? "Creating account…" : "Create account"}
        </Button>
      </form>
    </AuthCard>
  );
}
