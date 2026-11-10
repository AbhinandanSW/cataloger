"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { Button } from "@/components/Button/Button";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FeedMappingEditor } from "@/components/FeedMappingEditor/FeedMappingEditor";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { Select } from "@/components/Select/Select";
import { TextField } from "@/components/TextField/TextField";
import { useDeleteFeed, useFeed, useFeedRuns, usePreviewFeed, useSyncFeed, useUpdateFeed } from "@/hooks/useFeeds";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { FeedSummary } from "@/types/api";
import type { FeedFieldMapping } from "@/types/settings";
import { ApiRequestError } from "@/utils/apiClient";
import { feedHealth, SCHEDULE_OPTIONS, scheduleLabel } from "@/utils/feeds";
import { timeAgo } from "@/utils/format";
import { hasAdminRights, hasEditRights } from "@/utils/roles";
import { uploadFile } from "@/utils/upload";
import styles from "./page.module.css";

export default function FeedPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <FeedView />
    </Suspense>
  );
}

function FeedView() {
  const { workspace: ws, feedId } = useParams<{ workspace: string; feedId: string }>();
  const workspace = useWorkspace(ws);
  const feed = useFeed(feedId);
  const role = workspace.data?.role;

  if (feed.error instanceof ApiRequestError && feed.error.status === 404) {
    return (
      <div className={styles.page}>
        <EmptyState title="Feed not found" action={<Link href={`/w/${ws}/products/feeds`}>Back to feeds</Link>}>
          It may have been disconnected.
        </EmptyState>
      </div>
    );
  }
  if (!feed.data) return <div className={styles.page} />;
  return <FeedDetail ws={ws} feed={feed.data} isAdmin={hasAdminRights(role)} canSync={hasEditRights(role)} />;
}

function FeedDetail({ ws, feed, isAdmin, canSync }: { ws: string; feed: FeedSummary; isAdmin: boolean; canSync: boolean }) {
  const router = useRouter();
  const runs = useFeedRuns(feed.id, feed.syncing);
  const sync = useSyncFeed(ws, feed.id);
  const update = useUpdateFeed(ws, feed.id);
  const remove = useDeleteFeed(ws);
  const preview = usePreviewFeed();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mapping, setMapping] = useState<FeedFieldMapping | null>(null);
  const [url, setUrl] = useState(feed.sourceUrl ?? "");
  const [schedule, setSchedule] = useState(String(feed.syncIntervalMinutes));
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<Error | null>(null);
  const [deleting, setDeleting] = useState(false);
  const health = feedHealth(feed);

  async function editMapping() {
    await preview.mutateAsync({ feedId: feed.id });
    setMapping({ ...feed.fieldMapping });
  }

  async function saveMapping() {
    if (!mapping) return;
    await update.mutateAsync({ fieldMapping: mapping });
    setMapping(null);
  }

  async function uploadNewFile(file: File) {
    setUploading(true);
    setUploadError(null);
    try {
      const uploadKey = await uploadFile(file, "text/feed");
      await update.mutateAsync({ uploadKey });
    } catch (err) {
      setUploadError(err as Error);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className={styles.page}>
      <title>{`${feed.name} · Feeds`}</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}/products/feeds`}>Feeds</Link> /
          </>
        }
        title={feed.name}
        description={feed.isFile ? "Uploaded file" : feed.sourceUrl}
        actions={
          canSync ? (
            <Button variant="primary" disabled={feed.syncing || sync.isPending} onClick={() => sync.mutate()}>
              {feed.syncing ? "Syncing…" : "↻ Sync now"}
            </Button>
          ) : undefined
        }
      />
      <FormError error={sync.error} />

      <div className={styles.stats}>
        <div className={styles.stat}>
          <small>Status</small>
          <b className={styles[health.tone]}>{health.label}</b>
          {feed.lastError && <span className={styles.err}>{feed.lastError}</span>}
        </div>
        <div className={styles.stat}>
          <small>Products in feed</small>
          <b>{feed.activeCount.toLocaleString()}</b>
          <span>{(feed.productCount - feed.activeCount).toLocaleString()} removed</span>
        </div>
        <div className={styles.stat}>
          <small>Last sync</small>
          <b>{feed.lastSyncedAt ? timeAgo(new Date(feed.lastSyncedAt)) : "Never"}</b>
          <span>{scheduleLabel(feed)}</span>
        </div>
        <div className={styles.stat}>
          <small>Currency</small>
          <b>{feed.currency}</b>
          <span>{feed.sourceType.toUpperCase()} feed</span>
        </div>
      </div>

      {/* Columns */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2>Column mapping</h2>
          {isAdmin && !mapping && (
            <Button size="sm" disabled={preview.isPending} onClick={() => editMapping().catch(() => {})}>
              {preview.isPending ? "Reading feed…" : "Edit mapping"}
            </Button>
          )}
        </div>
        <FormError error={preview.error ?? update.error} />
        {mapping && preview.data ? (
          <>
            <FeedMappingEditor columns={preview.data.columns} sample={preview.data.sample[0]} mapping={mapping} onChange={setMapping} />
            <div className={styles.actions}>
              <Button variant="primary" disabled={update.isPending} onClick={() => saveMapping().catch(() => {})}>
                {update.isPending ? "Saving…" : "Save and re-sync"}
              </Button>
              <Button onClick={() => setMapping(null)}>Cancel</Button>
            </div>
          </>
        ) : (
          <dl className={styles.mapping}>
            {Object.entries(feed.fieldMapping).map(([field, col]) => (
              <div key={field}>
                <dt>{field}</dt>
                <dd>
                  <code>{col}</code>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {/* Source */}
      {isAdmin && (
        <section className={styles.card}>
          <h2>Source</h2>
          {feed.isFile ? (
            <div className={styles.actions}>
              <Button disabled={uploading} onClick={() => fileRef.current?.click()}>
                {uploading ? "Uploading…" : "Upload a new file"}
              </Button>
              <span className={styles.muted}>Products are updated from the new file right away.</span>
              <input
                ref={fileRef}
                type="file"
                hidden
                accept=".csv,.tsv,.txt,.xml"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadNewFile(f);
                  e.target.value = "";
                }}
              />
            </div>
          ) : (
            <div className={styles.sourceRow}>
              <TextField className={styles.grow} label="Feed URL" value={url} onChange={(e) => setUrl(e.target.value)} />
              <Select className={styles.schedule} label="Refresh" value={schedule} onChange={setSchedule} options={SCHEDULE_OPTIONS} />
              <Button
                disabled={update.isPending || (url === feed.sourceUrl && schedule === String(feed.syncIntervalMinutes))}
                onClick={() =>
                  update.mutate({
                    ...(url !== feed.sourceUrl ? { sourceUrl: url.trim() } : {}),
                    syncIntervalMinutes: Number(schedule),
                  })
                }
              >
                Save
              </Button>
            </div>
          )}
          <FormError error={uploadError} />
        </section>
      )}

      {/* History */}
      <section className={styles.card}>
        <h2>Sync history</h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Started</th>
                <th>Result</th>
                <th className={styles.num}>Added</th>
                <th className={styles.num}>Updated</th>
                <th className={styles.num}>Removed</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {runs.data?.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.startedAt).toLocaleString()}</td>
                  <td>
                    <span className={`${styles.pill} ${r.status === "ok" ? styles.ok : r.status === "failed" ? styles.bad : styles.warn}`}>
                      {r.status === "ok" ? "Done" : r.status === "failed" ? "Failed" : "Running"}
                    </span>
                  </td>
                  <td className={`${styles.num} ${styles.plus}`}>+{r.added}</td>
                  <td className={styles.num}>{r.updated}</td>
                  <td className={`${styles.num} ${styles.minus}`}>−{r.deactivated}</td>
                  <td className={styles.notes}>
                    {r.errors.length === 0 ? (
                      <span className={styles.muted}>—</span>
                    ) : (
                      <details>
                        <summary>{r.errors.length} {r.status === "failed" ? "error" : "skipped rows"}</summary>
                        <ul>
                          {r.errors.map((e, i) => (
                            <li key={i}>{e.row ? `Row ${e.row}: ${e.message}` : e.message}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {runs.data?.length === 0 && <p className={styles.emptyRow}>No syncs yet.</p>}
        </div>
      </section>

      {isAdmin && (
        <section className={`${styles.card} ${styles.danger}`}>
          <div>
            <h2>Disconnect feed</h2>
            <p className={styles.muted}>Its products are removed. Product hotspots keep their SKU and show a placeholder.</p>
          </div>
          <Button variant="danger" onClick={() => setDeleting(true)}>
            Disconnect…
          </Button>
        </section>
      )}

      <Modal
        open={deleting}
        title="Disconnect this feed?"
        onClose={() => setDeleting(false)}
        footer={
          <>
            <Button onClick={() => setDeleting(false)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutateAsync(feed.id).then(() => router.replace(`/w/${ws}/products/feeds`)).catch(() => {})}
            >
              {remove.isPending ? "Disconnecting…" : "Disconnect feed"}
            </Button>
          </>
        }
      >
        <FormError error={remove.error} />
        <p>
          “{feed.name}” and its {feed.productCount.toLocaleString()} products will be removed. Flipbooks keep working;
          product panels show a placeholder until another feed provides the same SKUs.
        </p>
      </Modal>
    </div>
  );
}
