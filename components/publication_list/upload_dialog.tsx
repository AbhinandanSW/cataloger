"use client";

import { useRef, useState, type DragEvent } from "react";
import { DEFAULT_DETECT, DetectOptionsFields } from "@/components/detect_options_fields";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { useFolders } from "@/hooks/queries/use_folders";
import { useUploadPublication } from "@/hooks/queries/use_publications";
import { cn } from "@/common/cn";
import { folder_options } from "@/common/folder_tree";
import { format_bytes } from "@/common/format";
import { max_upload_bytes, type PublicationLayout } from "@/types/enums";
import { Button, ProgressBar, RadioCards, Select, TextField } from "@/ui";

const MAX_BYTES = max_upload_bytes("application/pdf");

/** "autumn_catalog-2026.pdf" → "Autumn catalog 2026" */
function name_from_file(file_name: string) {
  const base = file_name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return base ? base[0].toUpperCase() + base.slice(1) : "Untitled";
}

/** Small drawing of one or two pages for the layout choice. */
function PagesIcon({ count }: { count: 1 | 2 }) {
  return (
    <span aria-hidden="true" className="flex flex-none">
      <i className="h-[19px] w-3.5 border-[1.5px] border-ink bg-surface" />
      {count === 2 && <i className="h-[19px] w-3.5 border-[1.5px] border-l-0 border-ink bg-surface" />}
    </span>
  );
}

const LAYOUTS = [
  { value: "booklet" as const, label: "Booklet", description: "Two pages side by side, like a magazine", icon: <PagesIcon count={2} /> },
  { value: "single" as const, label: "Single page", description: "One page at a time, for landscape or short PDFs", icon: <PagesIcon count={1} /> },
];

type UploadDialogProps = { ws: string; open: boolean; onClose: () => void; defaultFolderId?: string | null };

/** Upload a PDF to become a new publication. */
export function UploadDialog({ ws, open, onClose, defaultFolderId = null }: UploadDialogProps) {
  const folders = useFolders(ws);
  const upload = useUploadPublication(ws);
  const file_input = useRef<HTMLInputElement>(null);
  const [file, set_file] = useState<File | null>(null);
  const [file_error, set_file_error] = useState<string | null>(null);
  const [name, set_name] = useState("");
  const [folder_id, set_folder_id] = useState<string | null>(defaultFolderId);
  const [layout, set_layout] = useState<PublicationLayout>("booklet");
  const [detect, set_detect] = useState(DEFAULT_DETECT);
  const [dragging_over, set_dragging_over] = useState(false);
  const busy = upload.isPending;

  const choose = (picked: File | undefined) => {
    set_file_error(null);
    upload.reset();
    if (!picked) return;
    if (picked.type !== "application/pdf" && !/\.pdf$/i.test(picked.name)) return set_file_error("Choose a PDF file.");
    if (picked.size > MAX_BYTES) return set_file_error(`This PDF is ${format_bytes(picked.size)}. The limit is ${format_bytes(MAX_BYTES)}.`);
    set_file(picked);
    set_name((current) => current || name_from_file(picked.name));
  };

  const reset = () => {
    set_file(null);
    set_name("");
    set_file_error(null);
  };

  const close = () => {
    if (busy) return;
    reset();
    upload.reset();
    onClose();
  };

  const submit = async () => {
    if (!file || !name.trim()) return;
    await upload.mutateAsync({ file, name: name.trim(), folderId: folder_id, layout, autoHotspots: detect });
    reset();
    onClose();
  };

  const handle_drop = (event: DragEvent) => {
    event.preventDefault();
    set_dragging_over(false);
    choose(event.dataTransfer.files[0]);
  };

  const submit_label = !busy ? "Upload" : upload.progress < 1 ? `Uploading ${Math.round(upload.progress * 100)}%` : "Creating…";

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
            {submit_label}
          </Button>
        </>
      }
    >
      <div
        onDragOver={(event) => {
          event.preventDefault();
          set_dragging_over(true);
        }}
        onDragLeave={() => set_dragging_over(false)}
        onDrop={handle_drop}
        className={cn(
          "flex flex-col gap-2 rounded-lg border-[1.5px] border-dashed border-line bg-paper text-center",
          file ? "items-stretch border-solid px-3.5 py-3" : "items-center px-4 py-[22px]",
          dragging_over && "border-accent bg-accent-soft",
        )}
      >
        {file ? (
          <div className="flex items-center gap-3 text-left">
            <span aria-hidden="true" className="grid h-11 w-9 flex-none place-items-center rounded-[4px] bg-bad text-[10px] font-bold text-white">
              PDF
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate">{file.name}</b>
              <small className="text-muted">{format_bytes(file.size)}</small>
            </span>
            {!busy && (
              <Button size="sm" variant="ghost" onClick={() => file_input.current?.click()}>
                Change
              </Button>
            )}
          </div>
        ) : (
          <>
            <p>
              <b>Drop a PDF here</b> or
            </p>
            <Button size="sm" onClick={() => file_input.current?.click()}>
              Choose file
            </Button>
            <small className="text-xs text-muted">Up to {format_bytes(MAX_BYTES)}. Pages become images; hotspots are added for what you pick below.</small>
          </>
        )}
        <input
          ref={file_input}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(event) => {
            choose(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>

      {file_error && <FormError error={new Error(file_error)} />}
      {busy && <ProgressBar value={upload.progress} label="Uploading" />}
      <FormError error={upload.error} />

      <TextField label="Name" value={name} onChange={(event) => set_name(event.target.value)} disabled={busy} maxLength={200} />
      <Select label="Folder" value={folder_id ?? ""} options={folder_options(folders.data ?? [])} onChange={(value) => set_folder_id(value || null)} disabled={busy} />

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Layout</span>
        <RadioCards legend="Layout" columns={2} value={layout} options={LAYOUTS} onChange={set_layout} disabled={busy} />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Create hotspots automatically</h3>
        <DetectOptionsFields value={detect} onChange={set_detect} disabled={busy} />
      </div>
    </Modal>
  );
}
