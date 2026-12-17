"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { SectionCard } from "@/components/section_card";
import { useDuplicatePublication } from "@/hooks/queries/use_page_manager";
import { useDeletePublication } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { Button, TextField } from "@/ui";
import { ActionRow } from "./action_row";

/** Duplicate the publication, or delete it after typing its name. */
export function DangerZone({ ws, publication }: { ws: string; publication: PublicationDetail }) {
  const router = useRouter();
  const duplicate = useDuplicatePublication(ws);
  const remove = useDeletePublication(ws);
  const [confirming, set_confirming] = useState(false);
  const [typed, set_typed] = useState("");

  const close = () => {
    set_confirming(false);
    set_typed("");
  };

  const make_copy = () =>
    duplicate
      .mutateAsync({ id: publication.id, name: `${publication.name} (copy)`, folderId: publication.folderId })
      .then((copy) => router.push(`/w/${ws}/p/${copy.id}`))
      .catch(() => {});

  const delete_for_good = () =>
    remove
      .mutateAsync(publication.id)
      .then(() => router.replace(`/w/${ws}`))
      .catch(() => {});

  return (
    <SectionCard id="danger" title="Duplicate or delete" className="scroll-mt-4">
      <ActionRow title="Duplicate" description="A copy with the same pages, hotspots, contents and settings, as a draft.">
        <Button disabled={duplicate.isPending} onClick={make_copy}>
          <Copy size={15} aria-hidden="true" /> {duplicate.isPending ? "Copying…" : "Duplicate"}
        </Button>
      </ActionRow>
      <FormError error={duplicate.error} />

      <ActionRow danger title="Delete this publication" description="Removes its pages, hotspots, statistics and links for good. Orders already placed stay under Sales.">
        <Button variant="danger" onClick={() => set_confirming(true)}>
          <Trash2 size={15} aria-hidden="true" /> Delete
        </Button>
      </ActionRow>

      <Modal
        open={confirming}
        title={`Delete “${publication.name}”?`}
        onClose={close}
        footer={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button variant="danger" disabled={typed.trim() !== publication.name || remove.isPending} onClick={delete_for_good}>
              {remove.isPending ? "Deleting…" : "Delete for good"}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-muted">This cannot be undone. Readers with the link will see &ldquo;not available&rdquo;. Type the name to confirm.</p>
        <TextField label="Publication name" value={typed} onChange={(event) => set_typed(event.target.value)} placeholder={publication.name} autoFocus />
        <FormError error={remove.error} />
      </Modal>
    </SectionCard>
  );
}
