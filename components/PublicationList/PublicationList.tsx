"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpenText } from "lucide-react";
import { Button } from "@/components/Button/Button";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { StatusPill } from "@/components/StatusPill/StatusPill";
import { TextField } from "@/components/TextField/TextField";
import { UploadDialog } from "@/components/UploadDialog/UploadDialog";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFolders } from "@/hooks/useFolders";
import { useDuplicatePublication } from "@/hooks/usePageManager";
import {
  isConverting,
  useChangePublicationStatus,
  useDeletePublication,
  usePublications,
  useUpdatePublication,
} from "@/hooks/usePublications";
import type { PublicationSummary } from "@/types/api";
import { PUBLICATION_STATUSES, isPublicStatus, type PublicationStatus } from "@/types/enums";
import { folderOptions } from "@/utils/folderTree";
import { Select } from "@/components/Select/Select";
import { timeAgo } from "@/utils/format";
import styles from "./PublicationList.module.css";

type Props = {
  ws: string;
  title: string;
  crumbs?: ReactNode;
  /** Undefined = all publications in the workspace. */
  folderId?: string;
  canEdit: boolean;
  /** Rendered between the header and the grid (e.g. subfolders). */
  children?: ReactNode;
};

const STATUS_LABEL: Record<PublicationStatus, string> = {
  draft: "Draft",
  unlisted: "Unlisted",
  live: "Live",
  archived: "Archived",
};

const STATUS_HELP: Record<PublicationStatus, string> = {
  draft: "Only your team can see it",
  unlisted: "Anyone with the link",
  live: "Public and embeddable",
  archived: "Hidden from lists and readers",
};

type Dialog = { kind: "rename" | "move" | "duplicate" | "delete"; pub: PublicationSummary } | null;

export function PublicationList({ ws, title, crumbs, folderId, canEdit, children }: Props) {
  const [status, setStatus] = useState<PublicationStatus | undefined>();
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q.trim(), 250);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);

  const list = usePublications(ws, { folder: folderId, status, q: debouncedQ || undefined });
  const changeStatus = useChangePublicationStatus(ws);
  const items = list.data?.items ?? [];
  const filtered = !!status || !!debouncedQ;
  const counts = list.data?.counts;
  const allCount = counts ? counts.draft + counts.unlisted + counts.live : undefined;
  const countLabel = (n: number | undefined) => (n === undefined ? null : <span className={styles.count}>{n}</span>);

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          {crumbs && <div className={styles.crumbs}>{crumbs}</div>}
          <h1>{title}</h1>
        </div>
        {canEdit && (
          <div className={styles.headActions}>
            <Link className={styles.secondaryLink} href={`/w/${ws}/catalogs/new${folderId ? `?folder=${folderId}` : ""}`}>
              <BookOpenText size={16} strokeWidth={1.9} aria-hidden="true" /> Create catalog
            </Link>
            <Button variant="primary" onClick={() => setUploadOpen(true)}>
              <PlusIcon /> Upload PDF
            </Button>
          </div>
        )}
      </header>

      {children}

      <div className={styles.toolbar}>
        <div className={styles.chips} role="group" aria-label="Filter by status">
          <button type="button" className={!status ? styles.chipOn : styles.chip} aria-pressed={!status} onClick={() => setStatus(undefined)}>
            All {countLabel(allCount)}
          </button>
          {PUBLICATION_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              className={status === s ? styles.chipOn : styles.chip}
              aria-pressed={status === s}
              onClick={() => setStatus(status === s ? undefined : s)}
            >
              {STATUS_LABEL[s]} {countLabel(counts?.[s])}
            </button>
          ))}
        </div>
        <input
          type="search"
          className={styles.search}
          placeholder="Search publications…"
          aria-label="Search publications"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <FormError error={list.error ?? changeStatus.error} />

      {list.isPending ? (
        <div className={styles.grid} aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${styles.card} ${styles.skeleton}`} />
          ))}
        </div>
      ) : items.length === 0 ? (
        filtered ? (
          <EmptyState title="Nothing matches">Try another status or search term.</EmptyState>
        ) : (
          <EmptyState
            title={folderId ? "This folder is empty" : "No publications yet"}
            action={
              canEdit ? (
                <div className={styles.headActions}>
                  <Button variant="primary" onClick={() => setUploadOpen(true)}>
                    <PlusIcon /> Upload PDF
                  </Button>
                  <Link className={styles.secondaryLink} href={`/w/${ws}/catalogs/new${folderId ? `?folder=${folderId}` : ""}`}>
                    <BookOpenText size={16} strokeWidth={1.9} aria-hidden="true" /> Create from products
                  </Link>
                </div>
              ) : undefined
            }
          >
            Upload a PDF to turn it into a flipbook with clickable, shoppable hotspots.
          </EmptyState>
        )
      ) : (
        <div className={styles.grid}>
          {items.map((p) => (
            <PublicationCard
              key={p.id}
              ws={ws}
              pub={p}
              canEdit={canEdit}
              onStatus={(s) => changeStatus.mutate({ id: p.id, status: s })}
              onDialog={(kind) => setDialog({ kind, pub: p })}
            />
          ))}
        </div>
      )}

      {canEdit && (
        <UploadDialog ws={ws} open={uploadOpen} onClose={() => setUploadOpen(false)} defaultFolderId={folderId ?? null} />
      )}
      <PublicationDialogs ws={ws} dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

function PublicationCard({
  ws,
  pub,
  canEdit,
  onStatus,
  onDialog,
}: {
  ws: string;
  pub: PublicationSummary;
  canEdit: boolean;
  onStatus: (s: PublicationStatus) => void;
  onDialog: (kind: "rename" | "move" | "duplicate" | "delete") => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { copied, copy } = useCopyToClipboard();
  const menuRef = useRef<HTMLDivElement>(null);
  const converting = isConverting(pub);
  const failed = pub.processingStatus === "failed";
  const ready = pub.processingStatus === "ready";
  const editHref = `/w/${ws}/p/${pub.id}/edit`;
  const viewHref = `/v/${ws}/${pub.slug}`;
  const pct = pub.pageCount ? Math.round((pub.processingProgress / pub.pageCount) * 100) : 0;

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  const copyLink = () => copy(new URL(viewHref, window.location.origin).toString());
  const pick = (kind: "rename" | "move" | "duplicate" | "delete") => () => {
    setMenuOpen(false);
    onDialog(kind);
  };
  const needsReady = (st: PublicationStatus) => !ready && isPublicStatus(st);
  const badge = failed ? "failed" : converting ? "processing" : pub.status;

  return (
    <article className={styles.card}>
      <Link
        href={ready && canEdit ? editHref : viewHref}
        className={styles.cover}
        aria-label={`${ready && canEdit ? "Edit" : "View"} ${pub.name}`}
        target={ready && canEdit ? undefined : "_blank"}
      >
        {pub.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by our own API, already resized
          <img src={pub.coverUrl} alt="" loading="lazy" />
        ) : (
          <span className={styles.placeholder} aria-hidden="true">
            {failed ? "!" : "PDF"}
          </span>
        )}
        <span className={styles.badge}>
          <StatusPill status={badge} />
        </span>
        {converting && (
          <span className={styles.converting}>
            <span>{pub.pageCount ? `Converting ${pub.processingProgress} of ${pub.pageCount}` : "Waiting to convert…"}</span>
            <span className={styles.bar}>
              <i style={{ width: `${pct}%` }} />
            </span>
          </span>
        )}
      </Link>

      <div className={styles.meta}>
        <div className={styles.row}>
          <h3 title={pub.name}>{pub.name}</h3>
          <div className={styles.menuWrap} ref={menuRef}>
            <button
              type="button"
              className={styles.more}
              aria-label={`Actions for ${pub.name}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              ⋯
            </button>
            {menuOpen && (
              <div className={styles.menu} role="menu">
                {canEdit && ready && (
                  <Link role="menuitem" href={editHref}>
                    Edit hotspots
                  </Link>
                )}
                <Link role="menuitem" href={`/w/${ws}/p/${pub.id}`}>
                  Overview &amp; share
                </Link>
                {canEdit && ready && (
                  <Link role="menuitem" href={`/w/${ws}/p/${pub.id}/pages`}>
                    Manage pages
                  </Link>
                )}
                <a role="menuitem" href={viewHref} target="_blank" rel="noreferrer">
                  {pub.status === "draft" ? "Preview" : "View"} ↗
                </a>
                <button role="menuitem" type="button" onClick={copyLink}>
                  {copied ? "Link copied" : "Copy link"}
                </button>
                {canEdit && (
                  <>
                    <hr />
                    <span className={styles.menuLabel}>Status</span>
                    {PUBLICATION_STATUSES.map((s) => (
                      <button
                        key={s}
                        role="menuitemradio"
                        aria-checked={pub.status === s}
                        type="button"
                        disabled={pub.status === s || needsReady(s)}
                        title={needsReady(s) ? "Available when conversion is done" : STATUS_HELP[s]}
                        onClick={() => {
                          setMenuOpen(false);
                          onStatus(s);
                        }}
                      >
                        <span>{STATUS_LABEL[s]}</span>
                        {pub.status === s && <span aria-hidden="true">✓</span>}
                      </button>
                    ))}
                    <hr />
                    <button role="menuitem" type="button" onClick={pick("rename")}>
                      Rename…
                    </button>
                    <button role="menuitem" type="button" onClick={pick("move")}>
                      Move to folder…
                    </button>
                    {ready && (
                      <button role="menuitem" type="button" onClick={pick("duplicate")}>
                        Duplicate…
                      </button>
                    )}
                    <button
                      role="menuitem"
                      type="button"
                      className={styles.danger}
                      onClick={pick("delete")}
                    >
                      Delete…
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <small className={styles.muted}>
          {pub.pageCount ? `${pub.pageCount} pages · ` : ""}
          Edited {timeAgo(new Date(pub.updatedAt))}
        </small>
        {failed && pub.processingError && <p className={styles.error}>{pub.processingError}</p>}
        {pub.hasUnpublishedChanges && pub.status !== "draft" && (
          <p className={styles.note}>Unpublished changes</p>
        )}
      </div>
    </article>
  );
}

/** Each dialog mounts fresh (keyed by publication) so its form starts from the current values. */
function PublicationDialogs({ ws, dialog, onClose }: { ws: string; dialog: Dialog; onClose: () => void }) {
  if (!dialog) return null;
  const key = `${dialog.kind}-${dialog.pub.id}`;
  if (dialog.kind === "rename") return <RenameDialog key={key} ws={ws} pub={dialog.pub} onClose={onClose} />;
  if (dialog.kind === "move") return <MoveDialog key={key} ws={ws} pub={dialog.pub} onClose={onClose} />;
  if (dialog.kind === "duplicate") return <DuplicateDialog key={key} ws={ws} pub={dialog.pub} onClose={onClose} />;
  return <DeleteDialog key={key} ws={ws} pub={dialog.pub} onClose={onClose} />;
}

type DialogProps = { ws: string; pub: PublicationSummary; onClose: () => void };

function DuplicateDialog({ ws, pub, onClose }: DialogProps) {
  const duplicate = useDuplicatePublication(ws);
  const [name, setName] = useState(`${pub.name} (copy)`);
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
            onClick={() => duplicate.mutateAsync({ id: pub.id, name: name.trim() }).then(onClose).catch(() => {})}
          >
            {duplicate.isPending ? "Copying…" : "Duplicate"}
          </Button>
        </>
      }
    >
      <FormError error={duplicate.error} />
      <TextField label="Name of the copy" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus />
      <p className={styles.muted}>The copy is a draft with the same pages, hotspots and table of contents, in the same folder.</p>
    </Modal>
  );
}

function RenameDialog({ ws, pub, onClose }: DialogProps) {
  const update = useUpdatePublication(ws);
  const [name, setName] = useState(pub.name);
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
            onClick={() => update.mutateAsync({ id: pub.id, name: name.trim() }).then(onClose).catch(() => {})}
          >
            Save
          </Button>
        </>
      }
    >
      <FormError error={update.error} />
      <TextField label="Name" value={name} autoFocus onChange={(e) => setName(e.target.value)} maxLength={200} />
      <p className={styles.muted}>
        The public address stays /v/{ws}/{pub.slug}.
      </p>
    </Modal>
  );
}

function MoveDialog({ ws, pub, onClose }: DialogProps) {
  const update = useUpdatePublication(ws);
  const folders = useFolders(ws);
  const [folderId, setFolderId] = useState(pub.folderId ?? "");
  return (
    <Modal
      open
      title={`Move “${pub.name}”`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={update.isPending || folderId === (pub.folderId ?? "")}
            onClick={() => update.mutateAsync({ id: pub.id, folderId: folderId || null }).then(onClose).catch(() => {})}
          >
            Move
          </Button>
        </>
      }
    >
      <FormError error={update.error} />
      <Select label="Folder" value={folderId} options={folderOptions(folders.data ?? [])} onChange={setFolderId} />
    </Modal>
  );
}

function DeleteDialog({ ws, pub, onClose }: DialogProps) {
  const remove = useDeletePublication(ws);
  return (
    <Modal
      open
      title="Delete publication?"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutateAsync(pub.id).then(onClose).catch(() => {})}
          >
            {remove.isPending ? "Deleting…" : "Delete"}
          </Button>
        </>
      }
    >
      <FormError error={remove.error} />
      <p>
        “{pub.name}” and all its pages and hotspots will be deleted. Links to it will stop working. This cannot be
        undone.
      </p>
      {pub.status !== "draft" && <p className={styles.muted}>Tip: set it to Archived instead to hide it but keep it.</p>}
    </Modal>
  );
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
