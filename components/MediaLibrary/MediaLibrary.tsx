"use client";

import { useId, useState, type DragEvent, type ReactNode } from "react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { IMAGE_ACCEPT, VIDEO_ACCEPT, useAssets, useUploadAssets } from "@/hooks/useAssets";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { AssetItem } from "@/types/api";
import { formatBytes } from "@/utils/format";
import styles from "./MediaLibrary.module.css";

type Kind = "image" | "video";

/** Upload button + drop zone: drop files anywhere on `children`. */
function UploadArea({
  ws,
  kind,
  onUploaded,
  children,
}: {
  ws: string;
  kind?: Kind;
  onUploaded?: (items: AssetItem[]) => void;
  children: (open: () => void, busy: boolean) => ReactNode;
}) {
  const upload = useUploadAssets(ws);
  // Opened by id (not a ref) because children() runs during render.
  const inputId = useId();
  const openFiles = () => document.getElementById(inputId)?.click();
  const [over, setOver] = useState(false);
  const accept = kind === "image" ? IMAGE_ACCEPT : kind === "video" ? VIDEO_ACCEPT : `${IMAGE_ACCEPT},${VIDEO_ACCEPT}`;

  const send = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (files.length) upload.mutateAsync(files).then((items) => onUploaded?.(items), () => {});
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    send(e.dataTransfer.files);
  };

  return (
    <div
      className={`${styles.dropArea} ${over ? styles.over : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={onDrop}
    >
      {children(openFiles, upload.isPending)}
      {upload.isPending && (
        <div className={styles.progress} role="progressbar" aria-valuenow={Math.round(upload.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${Math.round(upload.progress * 100)}%` }} />
        </div>
      )}
      <FormError error={upload.error} />
      {over && <div className={styles.dropHint}>Drop to add to the media library</div>}
      <input
        id={inputId}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={(e) => {
          send(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** Square tile for one asset. */
export function AssetTile({ item, selected, order, onClick }: { item: AssetItem; selected?: boolean; order?: number; onClick?: () => void }) {
  return (
    <button type="button" className={`${styles.tile} ${selected ? styles.tileOn : ""}`} onClick={onClick} aria-pressed={selected} title={item.fileName}>
      <span className={styles.tileImg}>
        {item.thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
          <img src={item.thumbUrl} alt="" loading="lazy" draggable={false} />
        ) : (
          <span className={styles.videoIcon} aria-hidden="true">
            ▶
          </span>
        )}
        {order != null && <em className={styles.order}>{order}</em>}
      </span>
      <span className={styles.tileName}>{item.fileName}</span>
      <small>
        {item.width && item.height ? `${item.width}×${item.height} · ` : item.kind === "video" ? "Video · " : ""}
        {formatBytes(item.size)}
      </small>
    </button>
  );
}

/**
 * Pick one or several assets from the workspace library, or upload new ones right here.
 * `multiple` keeps the order in which they were clicked (for slideshows).
 */
export function MediaPicker({
  ws,
  open,
  kind,
  multiple = false,
  initial = [],
  title,
  onClose,
  onPick,
}: {
  ws: string;
  open: boolean;
  kind: Kind;
  multiple?: boolean;
  initial?: string[];
  title?: string;
  onClose: () => void;
  onPick: (ids: string[], items: AssetItem[]) => void;
}) {
  const [q, setQ] = useState("");
  const term = useDebouncedValue(q.trim(), 200);
  const assets = useAssets(ws, { kind, q: term || undefined });
  const [picked, setPicked] = useState<string[]>(initial);
  const items = assets.data ?? [];
  const byId = new Map(items.map((i) => [i.id, i]));

  const toggle = (id: string) => {
    if (!multiple) return setPicked([id]);
    setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  };

  return (
    <Modal
      open={open}
      title={title ?? (kind === "image" ? (multiple ? "Choose images" : "Choose an image") : "Choose a video")}
      onClose={onClose}
      width={760}
      footer={
        <>
          <span className={styles.footNote}>{multiple ? `${picked.length} selected, in this order` : ""}</span>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={picked.length === 0}
            onClick={() => {
              onPick(picked, picked.flatMap((id) => (byId.get(id) ? [byId.get(id)!] : [])));
              onClose();
            }}
          >
            {multiple ? "Use selected" : "Use this"}
          </Button>
        </>
      }
    >
      <UploadArea ws={ws} kind={kind} onUploaded={(created) => setPicked(multiple ? [...picked, ...created.map((c) => c.id)] : [created[0].id])}>
        {(openFiles, busy) => (
          <>
            <div className={styles.pickerBar}>
              <input type="search" placeholder="Search by file name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search media" />
              <Button size="sm" variant="primary" onClick={openFiles} disabled={busy}>
                {busy ? "Uploading…" : kind === "image" ? "Upload images" : "Upload video"}
              </Button>
            </div>
            {items.length === 0 && !assets.isPending ? (
              <p className={styles.empty}>
                {term ? "Nothing matches." : `No ${kind === "image" ? "images" : "videos"} yet. Upload some, or drop files here.`}
              </p>
            ) : (
              <div className={styles.grid}>
                {items.map((item) => (
                  <AssetTile
                    key={item.id}
                    item={item}
                    selected={picked.includes(item.id)}
                    order={multiple && picked.includes(item.id) ? picked.indexOf(item.id) + 1 : undefined}
                    onClick={() => toggle(item.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </UploadArea>
    </Modal>
  );
}

export { UploadArea };
