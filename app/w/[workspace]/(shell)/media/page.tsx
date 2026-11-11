"use client";

import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { AssetTile, UploadArea } from "@/components/MediaLibrary/MediaLibrary";
import { Modal } from "@/components/Modal/Modal";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { TextField } from "@/components/TextField/TextField";
import { useAssets, useDeleteAsset, useRenameAsset } from "@/hooks/useAssets";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { AssetItem } from "@/types/api";
import { formatBytes, timeAgo } from "@/utils/format";
import { hasEditRights } from "@/utils/roles";
import styles from "./page.module.css";

export default function MediaPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Media />
    </Suspense>
  );
}

const FILTERS = [
  { value: undefined, label: "All" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
] as const;

function Media() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const canEdit = hasEditRights(workspace.data?.role);
  const [kind, setKind] = useState<"image" | "video" | undefined>(undefined);
  const [q, setQ] = useState("");
  const term = useDebouncedValue(q.trim(), 200);
  const assets = useAssets(ws, { kind, q: term || undefined });
  const [openId, setOpenId] = useState<string | null>(null);
  const items = assets.data ?? [];
  const open = items.find((i) => i.id === openId) ?? null;

  return (
    <div className={styles.page}>
      <title>Media library</title>
      <PageHeader
        crumbs={workspace.data?.workspace.name}
        title="Media library"
        description="Images and videos for image, slideshow and video hotspots. Drop files anywhere below to add them."
      />
      <div className={styles.bar}>
        <div className={styles.chips} role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.label} type="button" aria-pressed={kind === f.value} className={kind === f.value ? styles.chipOn : styles.chip} onClick={() => setKind(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
        <input type="search" className={styles.search} placeholder="Search by file name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search media" />
      </div>

      {canEdit ? (
        <UploadArea ws={ws}>
          {(openFiles, busy) => (
            <>
              <div className={styles.uploadRow}>
                <Button variant="primary" onClick={openFiles} disabled={busy}>
                  {busy ? "Uploading…" : "+ Upload"}
                </Button>
                <span className={styles.muted}>PNG, JPEG, WebP up to 20 MB · MP4 up to 200 MB. Several at once is fine.</span>
              </div>
              <Grid items={items} loading={assets.isPending} filtered={!!term || !!kind} onOpen={setOpenId} />
            </>
          )}
        </UploadArea>
      ) : (
        <Grid items={items} loading={assets.isPending} filtered={!!term || !!kind} onOpen={setOpenId} />
      )}

      {open && <Details key={open.id} ws={ws} item={open} canEdit={canEdit} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function Grid({ items, loading, filtered, onOpen }: { items: AssetItem[]; loading: boolean; filtered: boolean; onOpen: (id: string) => void }) {
  if (loading) return <p className={styles.muted}>Loading…</p>;
  if (items.length === 0) {
    return <p className={styles.empty}>{filtered ? "Nothing matches." : "No media yet. Upload product photos, lifestyle shots or short videos."}</p>;
  }
  return (
    <div className={styles.grid}>
      {items.map((item) => (
        <AssetTile key={item.id} item={item} onClick={() => onOpen(item.id)} />
      ))}
    </div>
  );
}

function Details({ ws, item, canEdit, onClose }: { ws: string; item: AssetItem; canEdit: boolean; onClose: () => void }) {
  const [name, setName] = useState(item.fileName);
  const rename = useRenameAsset(ws);
  const remove = useDeleteAsset(ws);
  const [confirm, setConfirm] = useState(false);
  const copy = useCopyToClipboard();

  return (
    <Modal
      open
      title={item.fileName}
      onClose={onClose}
      width={720}
      footer={
        canEdit ? (
          confirm ? (
            <>
              <span className={styles.confirmText}>Delete this file for good?</span>
              <Button onClick={() => setConfirm(false)}>Keep</Button>
              <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutateAsync(item.id).then(onClose, () => setConfirm(false))}>
                {remove.isPending ? "Deleting…" : "Delete"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="danger" onClick={() => setConfirm(true)}>
                Delete…
              </Button>
              <span className={styles.spacer} />
              <Button onClick={onClose}>Close</Button>
              <Button
                variant="primary"
                disabled={!name.trim() || name.trim() === item.fileName || rename.isPending}
                onClick={() => rename.mutate({ id: item.id, fileName: name.trim() })}
              >
                Save name
              </Button>
            </>
          )
        ) : (
          <Button onClick={onClose}>Close</Button>
        )
      }
    >
      <div className={styles.preview}>
        {item.kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- asset from our API
          <img src={item.url} alt="" />
        ) : (
          <video src={item.url} controls playsInline preload="metadata" />
        )}
      </div>
      <dl className={styles.meta}>
        <div>
          <dt>Type</dt>
          <dd>{item.kind === "image" ? "Image" : "Video"}</dd>
        </div>
        {item.width && (
          <div>
            <dt>Size</dt>
            <dd>
              {item.width} × {item.height}
            </dd>
          </div>
        )}
        <div>
          <dt>File</dt>
          <dd>{formatBytes(item.size)}</dd>
        </div>
        <div>
          <dt>Added</dt>
          <dd>{timeAgo(new Date(item.createdAt))}</dd>
        </div>
        <div>
          <dt>Link</dt>
          <dd>
            <button type="button" className={styles.linkBtn} onClick={() => copy.copy(new URL(item.url, window.location.origin).href)}>
              {copy.copied ? "Copied" : "Copy file link"}
            </button>
          </dd>
        </div>
      </dl>
      {canEdit && <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />}
      <FormError error={rename.error ?? remove.error} />
    </Modal>
  );
}
