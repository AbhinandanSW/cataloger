"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { apiFetch } from "@/utils/apiClient";
import styles from "./UnlockForm.module.css";

/** Password prompt for a protected publication; calls onUnlocked once the cookie is set. */
export function UnlockForm({
  ws,
  slug,
  name,
  workspace,
  onUnlocked,
}: {
  ws: string;
  slug: string;
  name?: string;
  workspace?: string;
  onUnlocked: () => void;
}) {
  const [password, setPassword] = useState("");
  const unlock = useMutation({
    mutationFn: () => apiFetch<void>(`/v/${ws}/${slug}/unlock`, { method: "POST", body: { password } }),
    onSuccess: onUnlocked,
  });

  return (
    <div className={styles.wrap}>
      <title>{name ? `${name} · Password required` : "Password required"}</title>
      <form
        className={styles.card}
        onSubmit={(e) => {
          e.preventDefault();
          if (password) unlock.mutate();
        }}
      >
        <span className={styles.lock} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </span>
        {workspace && <span className={styles.ws}>{workspace}</span>}
        <h1>{name ?? "Protected publication"}</h1>
        <p>Enter the password you were given to open it.</p>
        <label className={styles.field}>
          <span>Password</span>
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              unlock.reset();
            }}
            aria-invalid={unlock.isError}
          />
        </label>
        {unlock.error && <p className={styles.error}>{unlock.error.message}</p>}
        <button type="submit" disabled={!password || unlock.isPending}>
          {unlock.isPending ? "Checking…" : "Open"}
        </button>
      </form>
    </div>
  );
}
