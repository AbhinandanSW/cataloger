"use client";

import { useState, type FormEvent } from "react";
import { FormError } from "@/components/form_error";
import { useUpdatePublication } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { Button, Input } from "@/ui";
import { SettingBlock, SettingNote } from "./setting_block";

/** Readers need a password to open the publication; team members never do. */
export function PasswordSetting({ ws, publication }: { ws: string; publication: PublicationDetail }) {
  const update = useUpdatePublication(ws);
  const [editing, set_editing] = useState(false);
  const [password, set_password] = useState("");
  const is_protected = publication.passwordProtected;

  const save = (value: string | null) =>
    update.mutateAsync({ id: publication.id, password: value }).then(() => {
      set_editing(false);
      set_password("");
    }, () => {});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save(password);
  };

  return (
    <SettingBlock title="Password">
      {is_protected && !editing && (
        <SettingNote
          actions={
            <>
              <Button variant="link" className="text-xs text-ink underline" onClick={() => set_editing(true)}>
                Change
              </Button>
              <Button variant="link" className="text-xs text-ink underline" onClick={() => save(null)} disabled={update.isPending}>
                Remove
              </Button>
            </>
          }
        >
          🔒 Readers need a password
        </SettingNote>
      )}
      {!is_protected && !editing && <p className="text-muted">Anyone with the link can open it. Add a password to share it with a few people only.</p>}

      {(editing || !is_protected) && (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <Input
            type="text"
            placeholder={is_protected ? "New password" : "Set a password"}
            value={password}
            minLength={4}
            maxLength={100}
            autoComplete="off"
            aria-label="Password"
            onChange={(event) => set_password(event.target.value)}
            className="h-[38px] min-w-40 flex-1"
          />
          <Button size="sm" type="submit" disabled={password.length < 4 || update.isPending}>
            {is_protected ? "Save" : "Protect"}
          </Button>
          {editing && (
            <Button size="sm" variant="ghost" onClick={() => set_editing(false)}>
              Cancel
            </Button>
          )}
        </form>
      )}

      {is_protected && <small className="text-muted">Changing or removing it asks everyone for the new password again.</small>}
      <FormError error={update.error} />
    </SettingBlock>
  );
}
