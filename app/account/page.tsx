"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { TextField } from "@/components/TextField/TextField";
import { useLogout } from "@/hooks/useAuth";
import { meKey, useMe } from "@/hooks/useMe";
import type { MeResponse, TwoStepSetup, TwoStepStatus } from "@/types/api";
import { apiFetch } from "@/utils/apiClient";
import { ROLE_LABELS } from "@/utils/roles";
import styles from "./page.module.css";

export default function AccountPage() {
  const me = useMe();
  const logout = useLogout();
  const first = me.data?.workspaces[0];

  return (
    <main className={styles.page}>
      <title>Account · Flipbook Studio</title>
      <div className={styles.inner}>
        <header className={styles.head}>
          <Link href={first ? `/w/${first.slug}` : "/onboarding"} className={styles.back}>
            ← Back to studio
          </Link>
          <h1>Your account</h1>
        </header>
        {me.data ? (
          <>
            {/* Keyed by name so the form resets after a save. */}
            <Profile key={me.data.user.name} me={me.data} />
            <Password />
            <TwoStep />
            <section className={styles.card}>
              <h2>Workspaces</h2>
              <ul className={styles.workspaces}>
                {me.data.workspaces.map((w) => (
                  <li key={w.id}>
                    <span className={styles.wsIcon} aria-hidden="true">
                      {w.name.slice(0, 1).toUpperCase()}
                    </span>
                    <Link href={`/w/${w.slug}`}>{w.name}</Link>
                    <small>{ROLE_LABELS[w.role]}</small>
                  </li>
                ))}
              </ul>
              <Link href="/onboarding" className={styles.link}>
                + Create a workspace
              </Link>
            </section>
            <div>
              <Button onClick={() => logout.mutate()} disabled={logout.isPending}>
                Sign out
              </Button>
            </div>
          </>
        ) : (
          <p className={styles.muted}>{me.error ? "Could not load your account." : "Loading…"}</p>
        )}
      </div>
    </main>
  );
}

function Profile({ me }: { me: MeResponse }) {
  const qc = useQueryClient();
  const [name, setName] = useState(me.user.name);
  const save = useMutation({
    mutationFn: () => apiFetch<{ user: MeResponse["user"] }>("/me", { method: "PATCH", body: { name: name.trim() } }),
    onSuccess: ({ user }) => qc.setQueryData<MeResponse>(meKey, (old) => (old ? { ...old, user } : old)),
  });
  return (
    <section className={styles.card}>
      <h2>Profile</h2>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        <TextField label="Email" value={me.user.email} readOnly hint="Used to sign in. Ask a workspace owner if it needs to change." />
        <FormError error={save.error} />
        <div>
          <Button type="submit" variant="primary" disabled={!name.trim() || name.trim() === me.user.name || save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </section>
  );
}

function Password() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const change = useMutation({
    mutationFn: () => apiFetch<void>("/me/password", { method: "POST", body: { currentPassword: current, newPassword: next } }),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setRepeat("");
    },
  });
  const tooShort = next.length > 0 && next.length < 8;
  const mismatch = repeat.length > 0 && repeat !== next;

  return (
    <section className={styles.card}>
      <h2>Password</h2>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          change.mutate();
        }}
      >
        <TextField label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          error={tooShort ? "Use at least 8 characters" : undefined}
        />
        <TextField
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          error={mismatch ? "The passwords do not match" : undefined}
        />
        <FormError error={change.error} />
        {change.isSuccess && <p className={styles.ok}>Password changed. Other devices were signed out.</p>}
        <div>
          <Button type="submit" variant="primary" disabled={!current || next.length < 8 || next !== repeat || change.isPending}>
            {change.isPending ? "Changing…" : "Change password"}
          </Button>
        </div>
      </form>
    </section>
  );
}

const twoStepKey = ["me", "two-step"] as const;

/** Two-step login: scan a QR code, confirm one code, save the recovery codes. */
function TwoStep() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: twoStepKey, queryFn: () => apiFetch<TwoStepStatus>("/me/two-step") });
  const [setup, setSetup] = useState<TwoStepSetup | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [recovery, setRecovery] = useState<string[] | null>(null);

  const start = useMutation({
    mutationFn: () => apiFetch<TwoStepSetup>("/me/two-step/setup", { method: "POST" }),
    onSuccess: setSetup,
  });
  const enable = useMutation({
    mutationFn: () => apiFetch<{ recoveryCodes: string[] }>("/me/two-step/enable", { method: "POST", body: { code } }),
    onSuccess: (res) => {
      setRecovery(res.recoveryCodes);
      setSetup(null);
      setCode("");
      void qc.invalidateQueries({ queryKey: twoStepKey });
    },
  });
  const disable = useMutation({
    mutationFn: () => apiFetch<void>("/me/two-step/disable", { method: "POST", body: { password } }),
    onSuccess: () => {
      setPassword("");
      setRecovery(null);
      void qc.invalidateQueries({ queryKey: twoStepKey });
    },
  });

  return (
    <section className={styles.card}>
      <h2>Two-step login</h2>
      {!status.data ? (
        <p className={styles.muted}>{status.error ? "Could not load this setting." : "Loading…"}</p>
      ) : recovery ? (
        <>
          <p className={styles.ok}>Two-step login is on.</p>
          <p className={styles.muted}>
            Save these recovery codes somewhere safe, such as a password manager. If you lose your phone, each code signs you in once. They are
            shown only now.
          </p>
          <ul className={styles.codes}>
            {recovery.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className={styles.row}>
            <Button onClick={() => void navigator.clipboard?.writeText(recovery.join("\n"))}>Copy codes</Button>
            <Button variant="primary" onClick={() => setRecovery(null)}>
              I have saved them
            </Button>
          </div>
        </>
      ) : status.data.enabled ? (
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            disable.mutate();
          }}
        >
          <p className={styles.muted}>
            On. Signing in asks for a code from your authenticator app. {status.data.recoveryCodesLeft} recovery code
            {status.data.recoveryCodesLeft === 1 ? "" : "s"} left.
          </p>
          <TextField
            label="Password, to turn it off"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <FormError error={disable.error} />
          <div>
            <Button type="submit" disabled={!password || disable.isPending}>
              {disable.isPending ? "Turning off…" : "Turn off two-step login"}
            </Button>
          </div>
        </form>
      ) : setup ? (
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            enable.mutate();
          }}
        >
          <p className={styles.muted}>
            1. Scan this code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy).
          </p>
          {/* Generated on our server from the secret above; not user content. */}
          <div className={styles.qr} dangerouslySetInnerHTML={{ __html: setup.qrSvg }} />
          <p className={styles.muted}>
            Can’t scan? Enter this key in the app: <code className={styles.secret}>{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          </p>
          <TextField
            label="2. Enter the 6-digit code the app shows"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
          />
          <FormError error={enable.error} />
          <div className={styles.row}>
            <Button type="submit" variant="primary" disabled={code.replace(/\s/g, "").length < 6 || enable.isPending}>
              {enable.isPending ? "Checking…" : "Turn on"}
            </Button>
            <Button type="button" onClick={() => setSetup(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className={styles.muted}>Off. Add a code from your phone to your password, so a leaked password alone cannot open your account.</p>
          <FormError error={start.error} />
          <div>
            <Button variant="primary" onClick={() => start.mutate()} disabled={start.isPending}>
              {start.isPending ? "Starting…" : "Set up two-step login"}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
