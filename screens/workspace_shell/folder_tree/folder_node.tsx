"use client";

import Link from "next/link";
import { cn } from "@/common/cn";
import type { FolderNode as Folder } from "@/types/api";
import { InlineInput } from "./inline_input";

export type Editing = { mode: "new-child" | "rename"; id: string } | null;

type FolderNodeProps = {
  ws: string;
  folder: Folder;
  depth: number;
  activeId?: string;
  canEdit: boolean;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
  editing: Editing;
  onEdit: (editing: Editing) => void;
  onDelete: (folder: Folder) => void;
  onRename: (id: string, name: string) => Promise<void>;
  onCreate: (parent_id: string, name: string) => Promise<void>;
  busy: boolean;
};

const ROW_CLASS = "flex min-h-8 items-center gap-0.5 rounded-sm pr-1";
const ACTION_CLASS = "size-[22px] cursor-pointer rounded-[4px] border-0 bg-transparent text-sm leading-none text-muted hover:bg-surface hover:text-ink";

/** One folder in the tree, with its subfolders below it. */
export function FolderNode(props: FolderNodeProps) {
  const { ws, folder, depth, activeId, canEdit, collapsed, onToggle, editing, onEdit, onDelete, onRename, onCreate, busy } = props;
  const open = !collapsed.has(folder.id);
  const has_children = folder.children.length > 0;
  const renaming = editing?.mode === "rename" && editing.id === folder.id;
  const adding_child = editing?.mode === "new-child" && editing.id === folder.id;

  return (
    <li>
      <div
        style={{ paddingLeft: 6 + depth * 14 }}
        className={cn(ROW_CLASS, "group", folder.id === activeId ? "bg-accent-soft font-semibold text-accent" : "text-muted hover:bg-surface-2 hover:text-ink")}
      >
        {has_children ? (
          <button
            type="button"
            onClick={() => onToggle(folder.id)}
            aria-label={open ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
            aria-expanded={open}
            className="h-[22px] w-[18px] flex-none cursor-pointer border-0 bg-transparent p-0 text-[11px] text-inherit"
          >
            {open ? "▾" : "▸"}
          </button>
        ) : (
          <span aria-hidden="true" className="w-[18px] flex-none" />
        )}

        {renaming ? (
          <InlineInput initial={folder.name} busy={busy} onCancel={() => onEdit(null)} onSubmit={(name) => onRename(folder.id, name)} />
        ) : (
          <Link
            href={`/w/${ws}/folders/${folder.id}`}
            className="flex min-w-0 flex-1 items-center gap-1.5 px-0.5 py-1 text-inherit no-underline before:h-[11px] before:w-3.5 before:flex-none before:rounded-[2px_3px_3px_3px] before:border-[1.5px] before:border-current before:opacity-70 before:content-['']"
          >
            <span className="truncate">{folder.name}</span>
            {folder.publicationCount > 0 && <span className="ml-auto min-w-5 rounded-full bg-surface-2 px-1.5 text-center text-[11px] tabular-nums text-muted">{folder.publicationCount}</span>}
          </Link>
        )}

        {canEdit && !renaming && (
          <span className="hidden gap-px group-focus-within:flex group-hover:flex">
            <button type="button" title="New subfolder" aria-label={`New subfolder in ${folder.name}`} onClick={() => onEdit({ mode: "new-child", id: folder.id })} className={ACTION_CLASS}>
              +
            </button>
            <button type="button" title="Rename" aria-label={`Rename ${folder.name}`} onClick={() => onEdit({ mode: "rename", id: folder.id })} className={ACTION_CLASS}>
              ✎
            </button>
            <button type="button" title="Delete" aria-label={`Delete ${folder.name}`} onClick={() => onDelete(folder)} className={ACTION_CLASS}>
              ×
            </button>
          </span>
        )}
      </div>

      {open && (has_children || adding_child) && (
        <ul className="m-0 flex list-none flex-col gap-px p-0">
          {folder.children.map((child) => (
            <FolderNode key={child.id} {...props} folder={child} depth={depth + 1} />
          ))}
          {adding_child && (
            <li className={ROW_CLASS} style={{ paddingLeft: 26 + (depth + 1) * 14 }}>
              <InlineInput placeholder="Folder name" busy={busy} onCancel={() => onEdit(null)} onSubmit={(name) => onCreate(folder.id, name)} />
            </li>
          )}
        </ul>
      )}
    </li>
  );
}
