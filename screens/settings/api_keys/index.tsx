"use client";

import Link from "next/link";
import { useState } from "react";
import { CopyField } from "@/components/copy_field";
import { PlanNotice } from "@/components/plan_notice";
import { SectionCard } from "@/components/section_card";
import { EXTERNAL_API_BASE } from "@/common/api_client";
import { useOrigin } from "@/hooks/use_origin";
import { useApiKeys } from "@/hooks/queries/use_plan";
import type { ApiKeySummary, CreatedApiKey } from "@/types/api";
import { CreateKeyForm } from "./create_key_form";
import { NewKeyDialog, RevokeKeyDialog } from "./key_dialogs";
import { KeyTable } from "./key_table";

type ApiKeysTabProps = { ws: string; workspaceId: string; canManage: boolean };

/** The workspace's identifiers and its API keys. Only admins see and manage keys. */
export function ApiKeysTab({ ws, workspaceId, canManage }: ApiKeysTabProps) {
  const keys = useApiKeys(ws, canManage);
  const origin = useOrigin();
  const [created, set_created] = useState<CreatedApiKey | null>(null);
  const [revoking, set_revoking] = useState<ApiKeySummary | null>(null);
  const base = `${origin}${EXTERNAL_API_BASE}`;

  const active = keys.data?.filter((key) => !key.revokedAt) ?? [];
  const revoked = keys.data?.filter((key) => key.revokedAt) ?? [];

  return (
    <>
      <SectionCard
        title="Workspace identifiers"
        actions={
          <span className="flex gap-4 text-sm font-semibold">
            <Link href={`/w/${ws}/integrations`} className="no-underline">
              How to use the API →
            </Link>
            <Link href="/docs/api" className="no-underline">
              API reference →
            </Link>
          </span>
        }
      >
        <div className="grid gap-3">
          <CopyField label="Workspace ID" value={workspaceId} />
          <CopyField label="Workspace address (slug)" value={ws} />
          <CopyField label="API base URL" value={base} />
        </div>
      </SectionCard>

      <SectionCard
        title="API keys"
        description={
          <>
            Keys let your own systems (a CMS, a shop, a dashboard) call the API without a person signing in. A <b>read</b> key can list and read; a <b>write</b> key can also publish and start
            feed syncs. Keys never manage members, settings or other keys.
          </>
        }
        actions={<span className="text-sm text-muted">{active.length} active</span>}
      >
        <PlanNotice ws={ws} feature="apiAccess">
          Existing keys stop working until API access is included again.
        </PlanNotice>

        {canManage ? (
          <>
            <CreateKeyForm ws={ws} onCreated={set_created} />
            {keys.data?.length === 0 && <p className="rounded-md border border-dashed border-line-strong p-[18px] text-center text-sm text-muted">No API keys yet.</p>}
            {active.length > 0 && <KeyTable keys={active} onRevoke={set_revoking} />}
            {revoked.length > 0 && (
              <details>
                <summary className="mb-2 cursor-pointer text-sm text-muted">{revoked.length} revoked</summary>
                <KeyTable keys={revoked} />
              </details>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">Only admins can see and create API keys.</p>
        )}
      </SectionCard>

      <NewKeyDialog created={created} base={base} ws={ws} onClose={() => set_created(null)} />
      <RevokeKeyDialog ws={ws} apiKey={revoking} onClose={() => set_revoking(null)} />
    </>
  );
}
