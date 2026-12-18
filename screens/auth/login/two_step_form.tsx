"use client";

import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth_card";
import { FormError } from "@/components/form_error";
import { useLoginTwoStep } from "@/hooks/queries/use_auth";
import { Button, TextField } from "@/ui";
import { AuthForm } from "../auth_form";

type TwoStepFormProps = {
  challenge: string;
  onDone: () => Promise<void>;
  /** Back to email and password, e.g. after the challenge expired. */
  onRestart: () => void;
};

/** Second step of signing in: a code from the authenticator app, or a recovery code. */
export function TwoStepForm({ challenge, onDone, onRestart }: TwoStepFormProps) {
  const verify = useLoginTwoStep();
  const [code, set_code] = useState("");
  const [use_recovery, set_use_recovery] = useState(false);
  const [redirecting, set_redirecting] = useState(false);
  const error_code = verify.error && "code" in verify.error ? verify.error.code : null;
  const expired = error_code === "expired" || error_code === "too_many_attempts";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await verify.mutateAsync({ challenge, code });
    set_redirecting(true);
    await onDone();
  };

  const switch_method = () => {
    set_use_recovery(!use_recovery);
    set_code("");
    verify.reset();
  };

  return (
    <AuthCard
      title="Two-step login"
      subtitle={
        use_recovery
          ? "Enter one of the recovery codes you saved when you turned on two-step login. Each code works once."
          : "Open your authenticator app and enter the 6-digit code for WizCatalog."
      }
      footer={
        <Button variant="link" onClick={onRestart}>
          Use a different account
        </Button>
      }
    >
      <AuthForm onSubmit={(event) => submit(event).catch(() => {})}>
        <FormError error={verify.error} />
        {use_recovery ? (
          <TextField label="Recovery code" autoComplete="off" autoFocus placeholder="xxxx-xxxx-xxxx" value={code} onChange={(event) => set_code(event.target.value)} />
        ) : (
          <TextField
            label="Code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={7}
            placeholder="123456"
            value={code}
            onChange={(event) => set_code(event.target.value.replace(/[^\d ]/g, ""))}
          />
        )}

        {expired ? (
          <Button size="lg" variant="primary" onClick={onRestart} className="mt-1.5">
            Start again
          </Button>
        ) : (
          <Button type="submit" size="lg" variant="primary" disabled={verify.isPending || redirecting || code.replace(/\s/g, "").length < 6} className="mt-1.5">
            {verify.isPending || redirecting ? "Checking…" : "Sign in"}
          </Button>
        )}

        <Button variant="link" onClick={switch_method}>
          {use_recovery ? "Use a code from the app" : "Lost your phone? Use a recovery code"}
        </Button>
      </AuthForm>
    </AuthCard>
  );
}
