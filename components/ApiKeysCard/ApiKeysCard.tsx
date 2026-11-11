"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { PlanNotice } from "@/components/PlanNotice/PlanNotice";
import { Select } from "@/components/Select/Select";
import { TextField } from "@/components/TextField/TextField";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useOrigin } from "@/hooks/useOrigin";
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from "@/hooks/usePlan";
import type { ApiKeyAccess, ApiKeySummary, CreatedApiKey } from "@/types/api";
import { API_BASE } from "@/utils/apiClient";
import { formatDateTime } from "@/utils/format";
import styles from "./ApiKeysCard.module.css";

/** A value with a Copy button (workspace id, API address, a new key). */
export function CopyField({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  const { copied, copy } = useCopyToClipboard();
  return (
    <div className={styles.copyField}>
      <span className={styles.label}>{label}</span>
      <div className={styles.copyRow}>
        <code className={mono ? styles.mono : undefined}>{value}</code>
        <Button size="sm" onClick={() => void copy(value)} aria-label={`Copy ${label}`}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

/** Settings > API: workspace id, API address and API keys (admins manage keys). */
export function ApiKeysCard({ ws, workspaceId, canManage }: { ws: string; workspaceId: string; canManage: boolean }) {
  const keys = useApiKeys(ws, canManage);
  const create = useCreateApiKey(ws);
  const revoke = useRevokeApiKey(ws);
  const [name, setName] = useState("");
  const [access, setAccess] = useState<ApiKeyAccess>("read");
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [revoking, setRevoking] = useState<ApiKeySummary | null>(null);
  const origin = useOrigin();

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const res = await create.mutateAsync({ name: name.trim(), access });
    setCreated(res);
    setName("");
  }

  const active = keys.data?.filter((k) => !k.revokedAt) ?? [];
  const revoked = keys.data?.filter((k) => k.revokedAt) ?? [];

  return (
    <>
      <section className={styles.card} aria-labelledby="ids-h">
        <div className={styles.head}>
          <h2 id="ids-h">Workspace identifiers</h2>
          <Link href={`/w/${ws}/integrations`} className={styles.link}>
            How to use the API →
          </Link>
        </div>
        <div className={styles.ids}>
          <CopyField label="Workspace ID" value={workspaceId} />
          <CopyField label="Workspace address (slug)" value={ws} />
          <CopyField label="API base URL" value={`${origin}${API_BASE}`} />
        </div>
      </section>

      <section className={styles.card} aria-labelledby="keys-h">
        <div className={styles.head}>
          <h2 id="keys-h">API keys</h2>
          <span className={styles.muted}>{active.length} active</span>
        </div>
        <p className={styles.muted}>
          Keys let your own systems (a CMS, a shop, a dashboard) call the API without a person signing in. A <b>read</b> key can
          list and read; a <b>write</b> key can also publish and start feed syncs. Keys never manage members, settings or other keys.
        </p>
        <PlanNotice ws={ws} feature="apiAccess">
          Existing keys stop working until API access is included again.
        </PlanNotice>

        {!canManage ? (
          <p className={styles.muted}>Only admins can see and create API keys.</p>
        ) : (
          <>
            <form className={styles.create} onSubmit={(e) => onCreate(e).catch(() => {})}>
              <TextField label="Key name" placeholder="e.g. Shop sync" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
              <Select
                label="Access"
                value={access}
                onChange={setAccess}
                options={[
                  { value: "read", label: "Read", description: "List and read publications, products, analytics" },
                  { value: "write", label: "Write", description: "Read, plus publish and start feed syncs" },
                ]}
              />
              <Button type="submit" variant="primary" disabled={create.isPending || !name.trim()}>
                {create.isPending ? "Creating…" : "Create key"}
              </Button>
            </form>
            <FormError error={create.error} />
            <FormError error={revoke.error} />

            {keys.data && keys.data.length === 0 && <p className={styles.empty}>No API keys yet.</p>}
            {active.length > 0 && <KeyTable keys={active} onRevoke={setRevoking} />}
            {revoked.length > 0 && (
              <details className={styles.revoked}>
                <summary>{revoked.length} revoked</summary>
                <KeyTable keys={revoked} />
              </details>
            )}
          </>
        )}
      </section>

      <Modal
        open={!!created}
        title="Copy your new API key"
        onClose={() => setCreated(null)}
        width={560}
        footer={
          <Button variant="primary" onClick={() => setCreated(null)}>
            I have copied it
          </Button>
        }
      >
        {created && (
          <div className={styles.modalBody}>
            <p>
              This is the only time the full key is shown. Store it in your server&apos;s secret settings; never in a browser or
              in code you share.
            </p>
            <CopyField label={`${created.apiKey.name} · ${created.apiKey.access}`} value={created.key} />
            <pre className={styles.example}>{`curl ${origin}${API_BASE}/workspaces/${ws}/publications \\\n  -H "Authorization: Bearer ${created.key.slice(0, 12)}…"`}</pre>
          </div>
        )}
      </Modal>

      <Modal
        open={!!revoking}
        title="Revoke API key?"
        onClose={() => setRevoking(null)}
        footer={
          <>
            <Button onClick={() => setRevoking(null)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={revoke.isPending}
              onClick={() => revoking && revoke.mutateAsync(revoking.id).then(() => setRevoking(null), () => {})}
            >
              {revoke.isPending ? "Revoking…" : "Revoke"}
            </Button>
          </>
        }
      >
        {revoking && (
          <p>
            “{revoking.name}” ({revoking.prefix}…) stops working at once. Anything using it will get “invalid API key” errors.
          </p>
        )}
      </Modal>
    </>
  );
}

function KeyTable({ keys, onRevoke }: { keys: ApiKeySummary[]; onRevoke?: (k: ApiKeySummary) => void }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Key</th>
            <th scope="col">Access</th>
            <th scope="col">Created</th>
            <th scope="col">Last used</th>
            {onRevoke && (
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => (
            <tr key={k.id}>
              <td>
                <b>{k.name}</b>
              </td>
              <td>
                <code className={styles.mono}>{k.prefix}…</code>
              </td>
              <td>
                <span className={k.access === "write" ? styles.write : styles.read}>{k.access}</span>
              </td>
              <td>
                {formatDateTime(k.createdAt)}
                {k.createdBy && <small> · {k.createdBy}</small>}
              </td>
              <td>{k.revokedAt ? `Revoked ${formatDateTime(k.revokedAt)}` : k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "Never"}</td>
              {onRevoke && (
                <td className={styles.actions}>
                  <Button size="sm" variant="ghost" onClick={() => onRevoke(k)}>
                    Revoke
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
