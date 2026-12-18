"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { useFolders } from "@/hooks/queries/use_folders";
import { useDuplicatePublication } from "@/hooks/queries/use_page_manager";
import { useDeletePublication, useUpdatePublication } from "@/hooks/queries/use_publications";
import { folder_options } from "@/common/folder_tree";
import type { PublicationSummary } from "@/types/api";
import { Button, Select, TextField } from "@/ui";
import type { DialogKind } from "./publication_card";

export type OpenDialog = { kind: DialogKind; publication: PublicationSummary } | null;

type DialogProps = { ws: string; publication: PublicationSummary; onClose: () => void };

/** The open dialog, mounted fresh per publication so its form starts from current values. */
export function PublicationDialogs({ ws, dialog, onClose }: { ws: string; dialog: OpenDialog; onClose: () => void }) {
  if (!dialog) return null;

  const props = { key: `${dialog.kind}-${dialog.publication.id}`, ws, publication: dialog.publication, onClose };
  switch (dialog.kind) {
    case "rename":
      return <RenameDialog {...props} />;
    case "move":
      return <MoveDialog {...props} />;
    case "duplicate":
      return <DuplicateDialog {...props} />;
    case "delete":
      return <DeleteDialog {...props} />;
  }
}

function RenameDialog({ ws, publication, onClose }: DialogProps) {
  const update = useUpdatePublication(ws);
  const [name, set_name] = useState(publication.name);

  return (
    <Modal
      open
      title="Rename publication"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!name.trim() || update.isPending}
            onClick={() => update.mutateAsync({ id: publication.id, name: name.trim() }).then(onClose, () => {})}
          >
            Save
          </Button>
        </>
      }
    >
      <FormError error={update.error} />
      <TextField label="Name" value={name} autoFocus maxLength={200} onChange={(event) => set_name(event.target.value)} />
      <p className="text-xs text-muted">
        The public address stays /v/{ws}/{publication.slug}.
      </p>
    </Modal>
  );
}

function MoveDialog({ ws, publication, onClose }: DialogProps) {
  const update = useUpdatePublication(ws);
  const folders = useFolders(ws);
  const [folder_id, set_folder_id] = useState(publication.folderId ?? "");

  return (
    <Modal
      open
      title={`Move “${publication.name}”`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={update.isPending || folder_id === (publication.folderId ?? "")}
            onClick={() => update.mutateAsync({ id: publication.id, folderId: folder_id || null }).then(onClose, () => {})}
          >
            Move
          </Button>
        </>
      }
    >
      <FormError error={update.error} />
      <Select label="Folder" value={folder_id} options={folder_options(folders.data ?? [])} onChange={set_folder_id} />
    </Modal>
  );
}

function DuplicateDialog({ ws, publication, onClose }: DialogProps) {
  const duplicate = useDuplicatePublication(ws);
  const [name, set_name] = useState(`${publication.name} (copy)`);

  return (
    <Modal
      open
      title="Duplicate publication"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!name.trim() || duplicate.isPending}
            onClick={() => duplicate.mutateAsync({ id: publication.id, name: name.trim() }).then(onClose, () => {})}
          >
            {duplicate.isPending ? "Copying…" : "Duplicate"}
          </Button>
        </>
      }
    >
      <FormError error={duplicate.error} />
      <TextField label="Name of the copy" value={name} autoFocus maxLength={200} onChange={(event) => set_name(event.target.value)} />
      <p className="text-xs text-muted">The copy is a draft with the same pages, hotspots and table of contents, in the same folder.</p>
    </Modal>
  );
}

function DeleteDialog({ ws, publication, onClose }: DialogProps) {
  const remove = useDeletePublication(ws);

  return (
    <Modal
      open
      title="Delete publication?"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutateAsync(publication.id).then(onClose, () => {})}>
            {remove.isPending ? "Deleting…" : "Delete"}
          </Button>
        </>
      }
    >
      <FormError error={remove.error} />
      <p>“{publication.name}” and all its pages and hotspots will be deleted. Links to it will stop working. This cannot be undone.</p>
      {publication.status !== "draft" && <p className="text-xs text-muted">Tip: set it to Archived instead to hide it but keep it.</p>}
    </Modal>
  );
}
