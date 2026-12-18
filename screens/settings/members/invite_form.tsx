"use client";

import { useState, type FormEvent } from "react";
import { FormError, field_errors } from "@/components/form_error";
import { useInviteMember } from "@/hooks/queries/use_workspace";
import { Button, Select, TextField } from "@/ui";
import { ROLE_OPTIONS, type AssignableRole } from "./roles";

/** Adds someone who already has an account to the workspace. */
export function InviteForm({ ws }: { ws: string }) {
  const invite = useInviteMember(ws);
  const [email, set_email] = useState("");
  const [role, set_role] = useState<AssignableRole>("editor");
  const email_error = field_errors(invite.error).email;

  async function submit(event: FormEvent) {
    event.preventDefault();
    await invite.mutateAsync({ email: email.trim(), role });
    set_email("");
  }

  return (
    <>
      <form onSubmit={(event) => submit(event).catch(() => {})} className="grid items-start gap-2.5 rounded-lg bg-surface-2 p-4 md:grid-cols-[1fr_170px_auto]">
        <TextField
          label="Add a member by email"
          type="email"
          placeholder="colleague@company.com"
          value={email}
          onChange={(event) => set_email(event.target.value)}
          error={email_error}
          hint="They need an account first. Invite emails come later."
        />
        <Select label="Role" value={role} options={ROLE_OPTIONS} onChange={set_role} />
        <Button type="submit" variant="primary" disabled={invite.isPending || !email.trim()} className="md:mt-[25px]">
          {invite.isPending ? "Adding…" : "Add member"}
        </Button>
      </form>
      <FormError error={invite.error && !email_error ? invite.error : null} />
    </>
  );
}
