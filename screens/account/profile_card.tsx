"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { useUpdateProfile } from "@/hooks/queries/use_account";
import type { MeResponse } from "@/types/api";
import { Button, TextField } from "@/ui";

export function ProfileCard({ me }: { me: MeResponse }) {
  const save = useUpdateProfile();
  const [name, set_name] = useState(me.user.name);
  const trimmed = name.trim();

  return (
    <SectionCard title="Profile">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(trimmed);
        }}
      >
        <TextField label="Name" value={name} onChange={(event) => set_name(event.target.value)} maxLength={100} required />
        <TextField label="Email" value={me.user.email} readOnly hint="Used to sign in. Ask a workspace owner if it needs to change." />
        <FormError error={save.error} />
        <div>
          <Button type="submit" variant="primary" disabled={!trimmed || trimmed === me.user.name || save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
