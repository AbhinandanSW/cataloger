"use client";

import { FormError } from "@/components/form_error";
import { usePublishPublication } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { is_public_status } from "@/types/enums";
import { Button } from "@/ui";

/** After saving: says when readers see the change, with Publish now for a public publication. */
export function PublishNote({ ws, publication }: { ws: string; publication: PublicationDetail }) {
  const publish = usePublishPublication(ws);
  const is_public = is_public_status(publication.status);

  if (publish.isSuccess && !publication.hasUnpublishedChanges) return <p className="text-sm font-semibold text-ok">Published. Readers now see the contents.</p>;
  if (!publication.hasUnpublishedChanges) return null;

  return (
    <>
      <div role="status" className="flex items-center justify-between gap-3 rounded-md border border-[#f3d9a4] bg-[#fff8ea] px-3.5 py-2.5 text-sm text-[#6b4a10]">
        <span>{is_public ? "Saved. Readers see these contents (and your other draft changes) after you publish." : "Saved. Readers see the contents once the publication is published."}</span>
        {is_public && (
          <Button size="sm" variant="primary" disabled={publish.isPending} onClick={() => publish.mutate(publication.id)}>
            {publish.isPending ? "Publishing…" : "Publish now"}
          </Button>
        )}
      </div>
      <FormError error={publish.error} />
    </>
  );
}
