"use client";

import { useState, type FormEvent } from "react";

type InlineInputProps = {
  initial?: string;
  placeholder?: string;
  busy: boolean;
  onSubmit: (value: string) => Promise<void>;
  onCancel: () => void;
};

/** A folder name typed in place. Enter or leaving the field saves; Esc or an unchanged name cancels. */
export function InlineInput({ initial = "", placeholder, busy, onSubmit, onCancel }: InlineInputProps) {
  const [value, set_value] = useState(initial);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const name = value.trim();
    if (!name || name === initial) return onCancel();
    onSubmit(name).catch(() => {});
  };

  return (
    <form onSubmit={submit} className="min-w-0 flex-1">
      <input
        autoFocus
        value={value}
        placeholder={placeholder}
        aria-label={placeholder ?? "Folder name"}
        disabled={busy}
        maxLength={100}
        onChange={(event) => set_value(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onCancel()}
        onBlur={() => !busy && submit()}
        className="w-full rounded-[4px] border border-accent bg-surface px-1.5 py-1 text-sm text-ink"
      />
    </form>
  );
}
