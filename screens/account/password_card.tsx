"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { useChangePassword } from "@/hooks/queries/use_account";
import { Alert, Button, TextField } from "@/ui";

export function PasswordCard() {
  const change = useChangePassword();
  const [current, set_current] = useState("");
  const [next, set_next] = useState("");
  const [repeat, set_repeat] = useState("");

  const submit = () =>
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          set_current("");
          set_next("");
          set_repeat("");
        },
      },
    );

  return (
    <SectionCard title="Password">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextField label="Current password" type="password" autoComplete="current-password" value={current} onChange={(event) => set_current(event.target.value)} />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(event) => set_next(event.target.value)}
          error={next.length > 0 && next.length < 8 ? "Use at least 8 characters" : undefined}
        />
        <TextField
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(event) => set_repeat(event.target.value)}
          error={repeat.length > 0 && repeat !== next ? "The passwords do not match" : undefined}
        />
        <FormError error={change.error} />
        {change.isSuccess && <Alert tone="ok">Password changed. Other devices were signed out.</Alert>}
        <div>
          <Button type="submit" variant="primary" disabled={!current || next.length < 8 || next !== repeat || change.isPending}>
            {change.isPending ? "Changing…" : "Change password"}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
