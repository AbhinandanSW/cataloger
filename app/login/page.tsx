"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthCard } from "@/components/AuthCard/AuthCard";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { TextField } from "@/components/TextField/TextField";
import { resolveHome, useLogin, useLoginTwoStep } from "@/hooks/useAuth";
import styles from "./page.module.css";

export default function LoginPage() {
  return (
    <>
      <title>Sign in · Flipbook Studio</title>
      {/* useSearchParams needs a Suspense boundary with Cache Components */}
      <Suspense fallback={<AuthCard title="Sign in">{null}</AuthCard>}>
        <LoginForm />
      </Suspense>
    </>
  );
}

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const login = useLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [redirecting, setRedirecting] = useState(false);
  const [challenge, setChallenge] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const res = await login.mutateAsync({ email, password });
    if ("twoStepRequired" in res) return setChallenge(res.challenge);
    setRedirecting(true);
    router.replace(await resolveHome(next));
  }

  const signupHref = next ? `/signup?next=${encodeURIComponent(next)}` : "/signup";

  if (challenge) {
    return (
      <TwoStepForm
        challenge={challenge}
        onDone={async () => router.replace(await resolveHome(next))}
        onRestart={() => {
          setChallenge(null);
          setPassword("");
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
          New here? <Link href={signupHref}>Create an account</Link>
        </>
      }
    >
      <form className={styles.form} onSubmit={(e) => onSubmit(e).catch(() => {})} noValidate>
        <FormError error={login.error} />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={login.isPending || redirecting || !email || !password}>
          {login.isPending || redirecting ? "Signing in…" : "Sign in"}
        </Button>
        <Link href="/forgot-password" className={styles.subtle}>
          Forgot your password?
        </Link>
      </form>
    </AuthCard>
  );
}

function TwoStepForm({ challenge, onDone, onRestart }: { challenge: string; onDone: () => Promise<void>; onRestart: () => void }) {
  const verify = useLoginTwoStep();
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const expired = verify.error && "code" in verify.error && (verify.error.code === "expired" || verify.error.code === "too_many_attempts");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await verify.mutateAsync({ challenge, code });
    setRedirecting(true);
    await onDone();
  }

  return (
    <AuthCard
      title="Two-step login"
      subtitle={
        useRecovery
          ? "Enter one of the recovery codes you saved when you turned on two-step login. Each code works once."
          : "Open your authenticator app and enter the 6-digit code for Flipbook Studio."
      }
      footer={
        <button type="button" className={styles.linkButton} onClick={onRestart}>
          Use a different account
        </button>
      }
    >
      <form className={styles.form} onSubmit={(e) => onSubmit(e).catch(() => {})} noValidate>
        <FormError error={verify.error} />
        {useRecovery ? (
          <TextField
            label="Recovery code"
            autoComplete="off"
            autoFocus
            placeholder="xxxx-xxxx-xxxx"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        ) : (
          <TextField
            label="Code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={7}
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
          />
        )}
        {expired ? (
          <Button type="button" variant="primary" onClick={onRestart}>
            Start again
          </Button>
        ) : (
          <Button type="submit" variant="primary" disabled={verify.isPending || redirecting || code.replace(/\s/g, "").length < 6}>
            {verify.isPending || redirecting ? "Checking…" : "Sign in"}
          </Button>
        )}
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => {
            setUseRecovery(!useRecovery);
            setCode("");
            verify.reset();
          }}
        >
          {useRecovery ? "Use a code from the app" : "Lost your phone? Use a recovery code"}
        </button>
      </form>
    </AuthCard>
  );
}
