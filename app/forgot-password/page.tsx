"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { AuthCard } from "@/components/AuthCard/AuthCard";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { TextField } from "@/components/TextField/TextField";
import { apiFetch } from "@/utils/apiClient";
import styles from "./page.module.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: () => apiFetch<void>("/auth/forgot", { method: "POST", body: { email } }) });

  return (
    <>
      <title>Reset password · Flipbook Studio</title>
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
          <div className={styles.sent}>
            <p>
              If <b>{email}</b> has an account, a reset link is on its way. It works for one hour.
            </p>
            {process.env.NODE_ENV !== "production" && (
              <p className={styles.dev}>
                Running locally: no email is sent. The link is printed in the server console and saved in <code>storage/outbox/</code>.
              </p>
            )}
            <Button onClick={() => send.reset()}>Use another email</Button>
          </div>
        ) : (
          <form
            className={styles.form}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (email) send.mutate();
            }}
          >
            <FormError error={send.error} />
            <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" variant="primary" disabled={!email || send.isPending}>
              {send.isPending ? "Sending…" : "Send reset link"}
            </Button>
          </form>
        )}
      </AuthCard>
    </>
  );
}
