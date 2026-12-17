"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { useCreateFolder, useUpdateFolder } from "@/hooks/queries/use_folders";
import type { FolderNode as Folder } from "@/types/api";
import { DeleteFolderDialog } from "./delete_folder_dialog";
import { FolderNode, type Editing } from "./folder_node";
import { InlineInput } from "./inline_input";

type FolderTreeProps = {
  ws: string;
  folders: Folder[];
  activeId?: string;
  canEdit: boolean;
  /** The root "new folder" field is opened by the sidebar's + button. */
  creatingRoot: boolean;
  onCreatingRootChange: (creating: boolean) => void;
};

/** The sidebar's folders: open, create, rename and delete. */
export function FolderTree({ ws, folders, activeId, canEdit, creatingRoot, onCreatingRootChange }: FolderTreeProps) {
  const create = useCreateFolder(ws);
  const update = useUpdateFolder(ws);
  const [editing, set_editing] = useState<Editing>(null);
  const [deleting, set_deleting] = useState<Folder | null>(null);
  const [collapsed, set_collapsed] = useState<Set<string>>(new Set());

  const set_open = (id: string, open: boolean) =>
    set_collapsed((current) => {
      const next = new Set(current);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });

  const edit = (next: Editing) => {
    create.reset();
    update.reset();
    set_editing(next);
    // A new subfolder appears inside its parent, so open it.
    if (next?.mode === "new-child") set_open(next.id, true);
  };

  const node_props = {
    ws,
    activeId,
    canEdit,
    collapsed,
    onToggle: (id: string) => set_open(id, collapsed.has(id)),
    editing,
    onEdit: edit,
    onDelete: set_deleting,
    busy: create.isPending || update.isPending,
    onRename: async (id: string, name: string) => {
      await update.mutateAsync({ id, name });
      set_editing(null);
    },
    onCreate: async (parent_id: string, name: string) => {
      await create.mutateAsync({ name, parentId: parent_id });
      set_editing(null);
    },
  };

  return (
    <div className="flex flex-col gap-1.5">
      <ul className="m-0 flex list-none flex-col gap-px p-0">
        {folders.map((folder) => (
          <FolderNode key={folder.id} {...node_props} folder={folder} depth={0} />
        ))}
        {creatingRoot && (
          <li className="flex min-h-8 items-center pl-[26px] pr-1">
            <InlineInput
              placeholder="Folder name"
              busy={create.isPending}
              onCancel={() => onCreatingRootChange(false)}
              onSubmit={async (name) => {
                await create.mutateAsync({ name, parentId: null });
                onCreatingRootChange(false);
              }}
            />
          </li>
        )}
      </ul>

      {folders.length === 0 && !creatingRoot && <p className="px-2 py-0.5 text-xs text-muted">No folders yet.</p>}
      <FormError error={create.error ?? update.error} />
      <DeleteFolderDialog ws={ws} folder={deleting} onClose={() => set_deleting(null)} />
    </div>
  );
}
