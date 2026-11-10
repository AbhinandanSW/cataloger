"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { FolderNode } from "@/types/api";
import { useCreateFolder, useDeleteFolder, useUpdateFolder } from "@/hooks/useFolders";
import { FormError } from "@/components/FormError/FormError";
import { Button } from "@/components/Button/Button";
import { Modal } from "@/components/Modal/Modal";
import styles from "./FolderTree.module.css";

type Props = {
  ws: string;
  nodes: FolderNode[];
  activeId?: string;
  canEdit: boolean;
  /** Root-level "new folder" input is controlled by the parent (sidebar header button). */
  creatingRoot: boolean;
  onCreatingRootChange: (v: boolean) => void;
};

type Editing = { mode: "new-child" | "rename"; id: string } | null;

/** Sidebar folder tree: navigate, create, rename and delete folders. */
export function FolderTree({ ws, nodes, activeId, canEdit, creatingRoot, onCreatingRootChange }: Props) {
  const create = useCreateFolder(ws);
  const update = useUpdateFolder(ws);
  const remove = useDeleteFolder(ws);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<FolderNode | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const error = create.error ?? update.error;

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const resetErrors = () => {
    create.reset();
    update.reset();
    remove.reset();
  };

  function renderNode(node: FolderNode, depth: number) {
    const isOpen = !collapsed.has(node.id);
    const hasChildren = node.children.length > 0;
    const isRenaming = editing?.mode === "rename" && editing.id === node.id;

    return (
      <li key={node.id}>
        <div
          className={`${styles.row} ${node.id === activeId ? styles.active : ""}`}
          style={{ paddingLeft: 6 + depth * 14 }}
        >
          {hasChildren ? (
            <button
              type="button"
              className={styles.caret}
              onClick={() => toggle(node.id)}
              aria-label={isOpen ? `Collapse ${node.name}` : `Expand ${node.name}`}
              aria-expanded={isOpen}
            >
              {isOpen ? "▾" : "▸"}
            </button>
          ) : (
            <span className={styles.caret} aria-hidden="true" />
          )}

          {isRenaming ? (
            <InlineInput
              initial={node.name}
              busy={update.isPending}
              onCancel={() => setEditing(null)}
              onSubmit={async (name) => {
                await update.mutateAsync({ id: node.id, name });
                setEditing(null);
              }}
            />
          ) : (
            <Link href={`/w/${ws}/folders/${node.id}`} className={styles.link}>
              <span className={styles.name}>{node.name}</span>
              {node.publicationCount > 0 && <span className={styles.count}>{node.publicationCount}</span>}
            </Link>
          )}

          {canEdit && !isRenaming && (
            <span className={styles.actions}>
              <button
                type="button"
                title="New subfolder"
                aria-label={`New subfolder in ${node.name}`}
                onClick={() => {
                  resetErrors();
                  setEditing({ mode: "new-child", id: node.id });
                  setCollapsed((p) => {
                    const n = new Set(p);
                    n.delete(node.id);
                    return n;
                  });
                }}
              >
                +
              </button>
              <button
                type="button"
                title="Rename"
                aria-label={`Rename ${node.name}`}
                onClick={() => {
                  resetErrors();
                  setEditing({ mode: "rename", id: node.id });
                }}
              >
                ✎
              </button>
              <button
                type="button"
                title="Delete"
                aria-label={`Delete ${node.name}`}
                onClick={() => {
                  resetErrors();
                  setDeleting(node);
                }}
              >
                ×
              </button>
            </span>
          )}
        </div>

        {isOpen && (hasChildren || (editing?.mode === "new-child" && editing.id === node.id)) && (
          <ul className={styles.list}>
            {node.children.map((c) => renderNode(c, depth + 1))}
            {editing?.mode === "new-child" && editing.id === node.id && (
              <li className={styles.row} style={{ paddingLeft: 26 + (depth + 1) * 14 }}>
                <InlineInput
                  placeholder="Folder name"
                  busy={create.isPending}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (name) => {
                    await create.mutateAsync({ name, parentId: node.id });
                    setEditing(null);
                  }}
                />
              </li>
            )}
          </ul>
        )}
      </li>
    );
  }

  const hasContent = deleting && (deleting.children.length > 0 || deleting.publicationCount > 0);

  return (
    <div className={styles.tree}>
      <Modal
        open={!!deleting}
        title="Delete folder?"
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={remove.isPending || !!hasContent}
              onClick={() => deleting && remove.mutateAsync(deleting.id).then(() => setDeleting(null)).catch(() => {})}
            >
              {remove.isPending ? "Deleting…" : "Delete folder"}
            </Button>
          </>
        }
      >
        <FormError error={remove.error} />
        {deleting &&
          (hasContent ? (
            <p>
              “{deleting.name}” still contains {deleting.children.length} subfolder(s) and {deleting.publicationCount}{" "}
              publication(s). Move or delete them first.
            </p>
          ) : (
            <p>“{deleting.name}” is empty and will be deleted. This cannot be undone.</p>
          ))}
      </Modal>
      <ul className={styles.list}>
        {nodes.map((n) => renderNode(n, 0))}
        {creatingRoot && (
          <li className={styles.row} style={{ paddingLeft: 26 }}>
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
      {nodes.length === 0 && !creatingRoot && <p className={styles.empty}>No folders yet.</p>}
      <div className={styles.error}>
        <FormError error={error} />
      </div>
    </div>
  );
}

function InlineInput({
  initial = "",
  placeholder,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: string;
  placeholder?: string;
  busy: boolean;
  onSubmit: (value: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!v || v === initial) return onCancel();
    onSubmit(v).catch(() => {});
  };
  return (
    <form onSubmit={submit} className={styles.inlineForm}>
      <input
        autoFocus
        className={styles.inlineInput}
        value={value}
        placeholder={placeholder}
        aria-label={placeholder ?? "Folder name"}
        disabled={busy}
        maxLength={100}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        onBlur={(e) => {
          if (!busy) submit(e as unknown as FormEvent);
        }}
      />
    </form>
  );
}
