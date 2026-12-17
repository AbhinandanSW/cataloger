"use client";

import { useState, type FormEvent } from "react";
import { FormError } from "@/components/form_error";
import { useCreateApiKey } from "@/hooks/queries/use_plan";
import type { ApiKeyAccess, CreatedApiKey } from "@/types/api";
import { Button, Select, TextField } from "@/ui";

const ACCESS_OPTIONS: { value: ApiKeyAccess; label: string; description: string }[] = [
  { value: "read", label: "Read", description: "List and read publications, products, analytics" },
  { value: "write", label: "Write", description: "Read, plus publish and start feed syncs" },
];

/** Names a new key and picks its access. The full key comes back once, through onCreated. */
export function CreateKeyForm({ ws, onCreated }: { ws: string; onCreated: (key: CreatedApiKey) => void }) {
  const create = useCreateApiKey(ws);
  const [name, set_name] = useState("");
  const [access, set_access] = useState<ApiKeyAccess>("read");

  async function submit(event: FormEvent) {
    event.preventDefault();
    onCreated(await create.mutateAsync({ name: name.trim(), access }));
    set_name("");
  }

  return (
    <>
      <form onSubmit={(event) => submit(event).catch(() => {})} className="grid items-end gap-2.5 rounded-lg bg-surface-2 p-4 md:grid-cols-[1fr_200px_auto]">
        <TextField label="Key name" placeholder="e.g. Shop sync" value={name} maxLength={80} onChange={(event) => set_name(event.target.value)} />
        <Select label="Access" value={access} onChange={set_access} options={ACCESS_OPTIONS} />
        <Button type="submit" variant="primary" disabled={create.isPending || !name.trim()}>
          {create.isPending ? "Creating…" : "Create key"}
        </Button>
      </form>
      <FormError error={create.error} />
    </>
  );
}
