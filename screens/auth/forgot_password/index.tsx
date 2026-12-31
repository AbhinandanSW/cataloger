"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { AuthCard } from "@/components/auth_card";
import { FormError } from "@/components/form_error";
import { api_fetch } from "@/common/api_client";
import { Alert, Button, TextField } from "@/ui";
import { AuthForm } from "../auth_form";

export function ForgotPasswordScreen() {
  const [email, set_email] = useState("");
  const send = useMutation({ mutationFn: () => api_fetch<void>("/auth/forgot", { method: "POST", body: { email } }) });

  return (
    <AuthCard
      title={send.isSuccess ? "Check your email" : "Reset your password"}
      subtitle={send.isSuccess ? undefined : "Enter your email and we will send you a link to choose a new password."}
      footer={
        <>
          Remembered it? <Link href="/login">Sign in</Link>
        </>
      }
    >
      {send.isSuccess ? (
        <div className="flex flex-col items-start gap-3.5">
          <p>
            If <b>{email}</b> has an account, a reset link is on its way. It works for one hour.
          </p>
          {["localhost", "127.0.0.1"].includes(window.location.hostname) && (
            <Alert tone="warn">
              The app runs on this computer. Without an email server the link is printed in the server window and saved in <code>local/storage/outbox/</code>.
            </Alert>
          )}
          <Button onClick={() => send.reset()}>Use another email</Button>
        </div>
      ) : (
        <AuthForm
          onSubmit={(event) => {
            event.preventDefault();
            if (email) send.mutate();
          }}
        >
          <FormError error={send.error} />
          <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(event) => set_email(event.target.value)} />
          <Button type="submit" size="lg" variant="primary" disabled={!email || send.isPending} className="mt-1.5">
            {send.isPending ? "Sending…" : "Send reset link"}
          </Button>
        </AuthForm>
      )}
    </AuthCard>
  );
}
