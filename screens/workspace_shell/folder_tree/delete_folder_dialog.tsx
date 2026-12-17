"use client";

import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { useDeleteFolder } from "@/hooks/queries/use_folders";
import type { FolderNode } from "@/types/api";
import { Button } from "@/ui";

/** Deletes an empty folder. A folder with content must be emptied first. */
export function DeleteFolderDialog({ ws, folder, onClose }: { ws: string; folder: FolderNode | null; onClose: () => void }) {
  const remove = useDeleteFolder(ws);
  const has_content = Boolean(folder && (folder.children.length > 0 || folder.publicationCount > 0));

  const close = () => {
    remove.reset();
    onClose();
  };

  return (
    <Modal
      open={Boolean(folder)}
      title="Delete folder?"
      onClose={close}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="danger" disabled={remove.isPending || has_content} onClick={() => folder && remove.mutateAsync(folder.id).then(close, () => {})}>
            {remove.isPending ? "Deleting…" : "Delete folder"}
          </Button>
        </>
      }
    >
      <FormError error={remove.error} />
      {folder &&
        (has_content ? (
          <p>
            “{folder.name}” still contains {folder.children.length} subfolder(s) and {folder.publicationCount} publication(s). Move or delete them first.
          </p>
        ) : (
          <p>“{folder.name}” is empty and will be deleted. This cannot be undone.</p>
        ))}
    </Modal>
  );
}
