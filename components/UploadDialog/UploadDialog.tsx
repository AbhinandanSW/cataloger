"use client";

import { useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/Button/Button";
import { DEFAULT_DETECT, DetectOptionsFields } from "@/components/DetectOptionsFields/DetectOptionsFields";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { TextField } from "@/components/TextField/TextField";
import { useFolders } from "@/hooks/useFolders";
import { useUploadPublication } from "@/hooks/usePublications";
import type { PublicationLayout } from "@/types/enums";
import { folderOptions } from "@/utils/folderTree";
import { Select } from "@/components/Select/Select";
import { maxUploadBytes } from "@/types/enums";
import { formatBytes } from "@/utils/format";
import styles from "./UploadDialog.module.css";

const MAX_BYTES = maxUploadBytes("application/pdf");

/** "autumn_catalog-2026.pdf" -> "Autumn catalog 2026" */
export function nameFromFile(fileName: string) {
  const base = fileName.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return base ? base[0].toUpperCase() + base.slice(1) : "Untitled";
}

type Props = { ws: string; open: boolean; onClose: () => void; defaultFolderId?: string | null };

export function UploadDialog({ ws, open, onClose, defaultFolderId = null }: Props) {
  const folders = useFolders(ws);
  const upload = useUploadPublication(ws);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [folderId, setFolderId] = useState<string | null>(defaultFolderId);
  const [layout, setLayout] = useState<PublicationLayout>("booklet");
  const [dragging, setDragging] = useState(false);
  const [detect, setDetect] = useState(DEFAULT_DETECT);

  const busy = upload.isPending;

  function pick(f: File | undefined) {
    setFileError(null);
    upload.reset();
    if (!f) return;
    if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) return setFileError("Choose a PDF file.");
    if (f.size > MAX_BYTES) return setFileError(`This PDF is ${formatBytes(f.size)}. The limit is ${formatBytes(MAX_BYTES)}.`);
    setFile(f);
    setName((n) => n || nameFromFile(f.name));
  }

  function close() {
    if (busy) return;
    setFile(null);
    setName("");
    setFileError(null);
    upload.reset();
    onClose();
  }

  async function submit() {
    if (!file || !name.trim()) return;
    await upload.mutateAsync({ file, name: name.trim(), folderId, layout, autoHotspots: detect });
    setFile(null);
    setName("");
    onClose();
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files[0]);
  };

  return (
    <Modal
      open={open}
      title="Upload a PDF"
      onClose={close}
      width={520}
      footer={
        <>
          <Button onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => submit().catch(() => {})} disabled={!file || !name.trim() || busy}>
            {busy ? (upload.progress < 1 ? `Uploading ${Math.round(upload.progress * 100)}%` : "Creating…") : "Upload"}
          </Button>
        </>
      }
    >
      <div
        className={`${styles.drop} ${dragging ? styles.dragging : ""} ${file ? styles.hasFile : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        {file ? (
          <div className={styles.file}>
            <span className={styles.pdf} aria-hidden="true">
              PDF
            </span>
            <span className={styles.fileName}>
              <b>{file.name}</b>
              <small>{formatBytes(file.size)}</small>
            </span>
            {!busy && (
              <Button size="sm" variant="ghost" onClick={() => inputRef.current?.click()}>
                Change
              </Button>
            )}
          </div>
        ) : (
          <>
            <p>
              <b>Drop a PDF here</b> or
            </p>
            <Button size="sm" onClick={() => inputRef.current?.click()}>
              Choose file
            </Button>
            <small>Up to {formatBytes(MAX_BYTES)}. Pages become images; hotspots are added for what you pick below.</small>
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {fileError && <FormError error={new Error(fileError)} />}

      {busy && (
        <div className={styles.progress} role="progressbar" aria-valuenow={Math.round(upload.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${Math.round(upload.progress * 100)}%` }} />
        </div>
      )}
      <FormError error={upload.error} />

      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} disabled={busy} maxLength={200} />

      <Select
        label="Folder"
        value={folderId ?? ""}
        options={folderOptions(folders.data ?? [])}
        onChange={(v) => setFolderId(v || null)}
        disabled={busy}
      />

      <fieldset className={styles.layout} disabled={busy}>
        <legend>Layout</legend>
        <label className={layout === "booklet" ? styles.on : ""}>
          <input type="radio" name="layout" checked={layout === "booklet"} onChange={() => setLayout("booklet")} />
          <span className={styles.icon} aria-hidden="true">
            <i />
            <i />
          </span>
          <span>
            <b>Booklet</b>
            <small>Two pages side by side, like a magazine</small>
          </span>
        </label>
        <label className={layout === "single" ? styles.on : ""}>
          <input type="radio" name="layout" checked={layout === "single"} onChange={() => setLayout("single")} />
          <span className={styles.icon} aria-hidden="true">
            <i />
          </span>
          <span>
            <b>Single page</b>
            <small>One page at a time, for landscape or short PDFs</small>
          </span>
        </label>
      </fieldset>

      <div className={styles.detect}>
        <h3>Create hotspots automatically</h3>
        <DetectOptionsFields value={detect} onChange={setDetect} disabled={busy} />
      </div>
    </Modal>
  );
}
