"use client";

import { CopyField } from "@/components/copy_field";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { useRevokeApiKey } from "@/hooks/queries/use_plan";
import type { ApiKeySummary, CreatedApiKey } from "@/types/api";
import { Button, CodeBlock } from "@/ui";

type NewKeyDialogProps = { created: CreatedApiKey | null; base: string; ws: string; onClose: () => void };

/** Shows a new key the only time it can be seen in full. */
export function NewKeyDialog({ created, base, ws, onClose }: NewKeyDialogProps) {
  return (
    <Modal
      open={Boolean(created)}
      title="Copy your new API key"
      onClose={onClose}
      width={560}
      footer={
        <Button variant="primary" onClick={onClose}>
          I have copied it
        </Button>
      }
    >
      {created && (
        <div className="flex flex-col gap-3.5">
          <p>This is the only time the full key is shown. Store it in your server&apos;s secret settings; never in a browser or in code you share.</p>
          <CopyField label={`${created.apiKey.name} · ${created.apiKey.access}`} value={created.key} />
          <CodeBlock>{`curl ${base}/workspaces/${ws}/publications \\\n  -H "Authorization: Bearer ${created.key.slice(0, 12)}…"`}</CodeBlock>
        </div>
      )}
    </Modal>
  );
}

/** Revokes a key after a confirmation; it stops working at once. */
export function RevokeKeyDialog({ ws, apiKey, onClose }: { ws: string; apiKey: ApiKeySummary | null; onClose: () => void }) {
  const revoke = useRevokeApiKey(ws);

  return (
    <Modal
      open={Boolean(apiKey)}
      title="Revoke API key?"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={revoke.isPending} onClick={() => apiKey && revoke.mutateAsync(apiKey.id).then(onClose, () => {})}>
            {revoke.isPending ? "Revoking…" : "Revoke"}
          </Button>
        </>
      }
    >
      <FormError error={revoke.error} />
      {apiKey && (
        <p>
          “{apiKey.name}” ({apiKey.prefix}…) stops working at once. Anything using it will get “invalid API key” errors.
        </p>
      )}
    </Modal>
  );
}
