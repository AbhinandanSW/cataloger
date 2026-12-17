"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { SectionCard } from "@/components/section_card";
import { useRestoreVersion } from "@/hooks/queries/use_page_manager";
import { useVersions } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { Button, Chip } from "@/ui";

type VersionsCardProps = { ws: string; publication: PublicationDetail; canEdit: boolean };

/** Every published version; editors can restore one into the draft. */
export function VersionsCard({ ws, publication, canEdit }: VersionsCardProps) {
  const versions = useVersions(publication.id);
  const restore = useRestoreVersion(ws, publication.id);
  const [restoring, set_restoring] = useState<number | null>(null);

  return (
    <SectionCard title="Published versions">
      {versions.data?.length ? (
        <ol className="m-0 flex list-none flex-col p-0">
          {versions.data.map((version) => (
            <li key={version.version} className="flex items-center gap-3 border-b border-line py-2 text-sm last:border-b-0">
              <b>v{version.version}</b>
              <span>{new Date(version.publishedAt).toLocaleString()}</span>
              <span className="text-muted">by {version.publishedBy}</span>
              <span className="ml-auto flex items-center gap-3">
                {version.version === publication.publishedVersion && <Chip tone="ok">Current</Chip>}
                {canEdit && (
                  <Button size="sm" className="h-6 rounded-full px-2.5 text-xs" onClick={() => set_restoring(version.version)}>
                    Restore
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">Not published yet.</p>
      )}

      <Modal
        open={restoring != null}
        title={`Restore version ${restoring}?`}
        onClose={() => !restore.isPending && set_restoring(null)}
        footer={
          <>
            <Button onClick={() => set_restoring(null)} disabled={restore.isPending}>
              Cancel
            </Button>
            <Button variant="primary" disabled={restore.isPending} onClick={() => restore.mutateAsync(restoring!).then(() => set_restoring(null), () => {})}>
              {restore.isPending ? "Restoring…" : "Restore to draft"}
            </Button>
          </>
        }
      >
        <FormError error={restore.error} />
        <p className="text-sm text-muted">
          The hotspots and contents of v{restoring} replace the current draft. The pages themselves stay as they are now. Readers keep seeing the published version until you publish again.
        </p>
      </Modal>
    </SectionCard>
  );
}
