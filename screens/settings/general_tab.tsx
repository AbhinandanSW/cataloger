"use client";

import { useState, type FormEvent } from "react";
import { CopyField } from "@/components/copy_field";
import { FormError, field_errors } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { useUpdateWorkspace } from "@/hooks/queries/use_workspace";
import { Button, TextField } from "@/ui";

type GeneralTabProps = { ws: string; id: string; name: string; canEdit: boolean };

/** The workspace's name, address and id. */
export function GeneralTab({ ws, id, name, canEdit }: GeneralTabProps) {
  const update = useUpdateWorkspace(ws);
  const [value, set_value] = useState(name);
  const [saved, set_saved] = useState(false);
  const new_name = value.trim();

  async function save(event: FormEvent) {
    event.preventDefault();
    set_saved(false);
    await update.mutateAsync({ name: new_name });
    set_saved(true);
  }

  return (
    <SectionCard title="General">
      <form onSubmit={(event) => save(event).catch(() => {})} className="flex max-w-[440px] flex-col gap-3.5">
        <FormError error={update.error} />
        <TextField
          label="Workspace name"
          value={value}
          disabled={!canEdit}
          onChange={(event) => {
            set_saved(false);
            set_value(event.target.value);
          }}
          error={field_errors(update.error).name}
        />
        <TextField
          label="Address"
          value={ws}
          readOnly
          disabled
          hint={
            <>
              Public viewer links use <code>/v/{ws}/…</code>. The address cannot be changed yet.
            </>
          }
        />
        <CopyField label="Workspace ID" value={id} />
        {canEdit && (
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" disabled={update.isPending || !new_name || new_name === name}>
              {update.isPending ? "Saving…" : "Save"}
            </Button>
            {saved && <span className="text-sm font-semibold text-ok">Saved</span>}
          </div>
        )}
      </form>
    </SectionCard>
  );
}
