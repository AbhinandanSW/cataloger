"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button } from "@/components/Button/Button";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { usePdfOutline, useSaveToc } from "@/hooks/usePageManager";
import { usePages, usePublication, usePublishPublication } from "@/hooks/usePublications";
import { isPublicStatus } from "@/types/enums";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { EditorPage, PublicationDetail } from "@/types/api";
import type { TocEntry } from "@/types/overlay";
import { ApiRequestError } from "@/utils/apiClient";
import { publicationTabs } from "@/utils/publicationTabs";
import { hasEditRights } from "@/utils/roles";
import styles from "./page.module.css";

export default function ContentsPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Contents />
    </Suspense>
  );
}

function Contents() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const workspace = useWorkspace(ws);
  const pub = usePublication(id);
  const pages = usePages(id, pub.data?.processingStatus === "ready");
  const base = `/w/${ws}/p/${id}`;

  if (pub.error instanceof ApiRequestError && pub.error.status === 404) {
    return (
      <div className={styles.page}>
        <EmptyState title="Publication not found" action={<Link href={`/w/${ws}`}>Back to publications</Link>}>
          It may have been deleted.
        </EmptyState>
      </div>
    );
  }
  const p = pub.data;
  if (!p) return <div className={styles.page} />;

  return (
    <div className={styles.page}>
      <title>{`${p.name} · Contents`}</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}`}>Publications</Link> /
          </>
        }
        title={p.name}
        description="The table of contents readers open from the viewer's sidebar. Each entry jumps to its page."
        tabs={publicationTabs(base, "contents")}
      />
      {/* Keyed by the saved contents: after saving the form starts from what was stored. */}
      <TocEditor key={JSON.stringify(p.toc)} ws={ws} pub={p} pages={pages.data ?? []} editable={hasEditRights(workspace.data?.role)} />
    </div>
  );
}

const newId = () => Math.random().toString(36).slice(2, 10);

function TocEditor({ ws, pub, pages, editable }: { ws: string; pub: PublicationDetail; pages: EditorPage[]; editable: boolean }) {
  const [entries, setEntries] = useState<TocEntry[]>(pub.toc);
  const [confirmImport, setConfirmImport] = useState<TocEntry[] | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const save = useSaveToc(ws, pub.id);
  const publish = usePublishPublication(ws);
  const outline = usePdfOutline(pub.id);
  const dirty = JSON.stringify(entries) !== JSON.stringify(pub.toc);
  const invalid = entries.some((e) => !e.title.trim() || !(e.page >= 1 && e.page <= pub.pageCount));

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (i: number, patch: Partial<TocEntry>) => setEntries(entries.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= entries.length) return;
    const next = [...entries];
    [next[i], next[j]] = [next[j], next[i]];
    setEntries(next);
  };
  const add = () => {
    const last = entries.at(-1);
    const entry = { id: newId(), title: "", page: Math.min((last?.page ?? 0) + 1, pub.pageCount), level: last?.level ?? 0 };
    setEntries([...entries, entry]);
    setFocusId(entry.id); // type the title right away
  };

  async function importOutline() {
    const found = await outline.mutateAsync();
    if (entries.length === 0) setEntries(found);
    else setConfirmImport(found);
  }

  return (
    <>
      <div className={styles.toolbar}>
        <span className={styles.count}>
          {entries.length} entr{entries.length === 1 ? "y" : "ies"}
        </span>
        {editable && (
          <>
            <Button size="sm" onClick={() => importOutline().catch(() => {})} disabled={outline.isPending || pub.processingStatus !== "ready"}>
              {outline.isPending ? "Reading PDF…" : "Import PDF bookmarks"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEntries([...entries].sort((a, b) => a.page - b.page))} disabled={entries.length < 2}>
              Sort by page
            </Button>
          </>
        )}
        <span className={styles.spacer} />
        {dirty && <span className={styles.unsaved}>Unsaved changes</span>}
        {editable && (
          <>
            <Button size="sm" onClick={() => setEntries(pub.toc)} disabled={!dirty || save.isPending}>
              Discard
            </Button>
            <Button size="sm" variant="primary" onClick={() => save.mutate(entries)} disabled={!dirty || invalid || save.isPending}>
              {save.isPending ? "Saving…" : "Save contents"}
            </Button>
          </>
        )}
      </div>
      <FormError error={save.error ?? outline.error ?? publish.error} />
      {editable && !dirty && pub.hasUnpublishedChanges && (
        <div className={styles.publishNote} role="status">
          <span>
            {isPublicStatus(pub.status)
              ? "Saved. Readers see these contents (and your other draft changes) after you publish."
              : "Saved. Readers see the contents once the publication is published."}
          </span>
          {isPublicStatus(pub.status) && (
            <Button size="sm" variant="primary" disabled={publish.isPending} onClick={() => publish.mutate(pub.id)}>
              {publish.isPending ? "Publishing…" : "Publish now"}
            </Button>
          )}
        </div>
      )}
      {publish.isSuccess && !pub.hasUnpublishedChanges && <p className={styles.ok}>Published. Readers now see the contents.</p>}
      {outline.data && outline.data.length === 0 && <p className={styles.muted}>This PDF has no bookmarks to import.</p>}

      {entries.length === 0 ? (
        <div className={styles.empty}>
          <b>No contents yet</b>
          <p className={styles.muted}>Add chapters by hand, or import the bookmarks saved in your PDF. Readers only see a Contents button when there are entries.</p>
          {editable && (
            <Button variant="primary" onClick={add}>
              + Add entry
            </Button>
          )}
        </div>
      ) : (
        <ol className={styles.list}>
          {entries.map((e, i) => {
            const page = pages[e.page - 1];
            const pageOk = e.page >= 1 && e.page <= pub.pageCount;
            return (
              <li key={e.id} className={styles.row} style={{ marginLeft: e.level * 28 }}>
                <span className={styles.thumb}>
                  {page?.images && (
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
                    <img src={page.images.thumb} alt="" />
                  )}
                </span>
                <input
                  className={`${styles.title} ${e.level === 0 ? styles.chapter : ""}`}
                  value={e.title}
                  placeholder={e.level === 0 ? "Chapter title" : "Section title"}
                  aria-label="Title"
                  maxLength={200}
                  autoFocus={e.id === focusId}
                  disabled={!editable}
                  onChange={(ev) => update(i, { title: ev.target.value })}
                />
                <label className={styles.pageField}>
                  <span>Page</span>
                  <input
                    type="number"
                    min={1}
                    max={pub.pageCount}
                    value={e.page}
                    aria-invalid={!pageOk}
                    disabled={!editable}
                    onChange={(ev) => update(i, { page: Number(ev.target.value) })}
                  />
                </label>
                {editable && (
                  <span className={styles.actions}>
                    <button type="button" title="Outdent" aria-label="Outdent" disabled={e.level === 0} onClick={() => update(i, { level: e.level - 1 })}>
                      ⇤
                    </button>
                    <button type="button" title="Indent" aria-label="Indent" disabled={e.level === 2} onClick={() => update(i, { level: e.level + 1 })}>
                      ⇥
                    </button>
                    <button type="button" title="Move up" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                      ↑
                    </button>
                    <button type="button" title="Move down" aria-label="Move down" disabled={i === entries.length - 1} onClick={() => move(i, 1)}>
                      ↓
                    </button>
                    <button type="button" title="Remove" aria-label="Remove" className={styles.remove} onClick={() => setEntries(entries.filter((_, j) => j !== i))}>
                      ×
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {editable && entries.length > 0 && (
        <div>
          <Button onClick={add}>+ Add entry</Button>
        </div>
      )}
      <p className={styles.muted}>Changes are part of the draft: readers see them after you publish.</p>

      <Modal
        open={confirmImport != null}
        title="Replace the contents?"
        onClose={() => setConfirmImport(null)}
        footer={
          <>
            <Button onClick={() => (setEntries([...entries, ...(confirmImport ?? [])]), setConfirmImport(null))}>Add to the end</Button>
            <Button variant="primary" onClick={() => (setEntries(confirmImport ?? []), setConfirmImport(null))}>
              Replace
            </Button>
          </>
        }
      >
        <p className={styles.muted}>
          The PDF has {confirmImport?.length ?? 0} bookmarks. Replace your {entries.length} entries with them, or add them to the end? Nothing is saved until
          you click Save contents.
        </p>
      </Modal>
    </>
  );
}
