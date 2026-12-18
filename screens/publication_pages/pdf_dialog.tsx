"use client";

import { useRef, useState } from "react";
import { DEFAULT_DETECT, DetectOptionsFields } from "@/components/detect_options_fields";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { format_bytes } from "@/common/format";
import { usePdfPages } from "@/hooks/queries/use_page_manager";
import type { PublicationDetail } from "@/types/api";
import { max_upload_bytes } from "@/types/enums";
import { Button, ProgressBar, RadioCards, TextField } from "@/ui";

const MAX_BYTES = max_upload_bytes("application/pdf");

type Where = "start" | "end" | "after";

type PdfDialogProps = {
  ws: string;
  publication: PublicationDetail;
  /** "insert" adds the PDF's pages; "replace" swaps every page for the new PDF's. */
  mode: "insert" | "replace";
  /** Insert after this page number; 0 is the start. */
  after: number;
  onClose: () => void;
};

/** Uploads a PDF to add pages, or to replace the publication's pages. */
export function PdfDialog({ ws, publication, mode, after: initial_after, onClose }: PdfDialogProps) {
  const action = usePdfPages(ws, publication.id);
  const file_input = useRef<HTMLInputElement>(null);
  const [file, set_file] = useState<File | null>(null);
  const [file_error, set_file_error] = useState<string | null>(null);
  const [where, set_where] = useState<Where>(initial_after === 0 ? "start" : initial_after >= publication.pageCount ? "end" : "after");
  const [after_page, set_after_page] = useState(String(Math.max(1, Math.min(initial_after, publication.pageCount))));
  const [detect, set_detect] = useState(DEFAULT_DETECT);
  const busy = action.isPending;
  const inserting = mode === "insert";

  const after = where === "start" ? 0 : where === "end" ? publication.pageCount : Number(after_page);
  const after_valid = Number.isInteger(after) && after >= 0 && after <= publication.pageCount;

  function pick(chosen: File | undefined) {
    set_file_error(null);
    if (!chosen) return;
    if (chosen.type !== "application/pdf" && !/\.pdf$/i.test(chosen.name)) return set_file_error("Choose a PDF file.");
    if (chosen.size > MAX_BYTES) return set_file_error(`This PDF is ${format_bytes(chosen.size)}. The limit is ${format_bytes(MAX_BYTES)}.`);
    set_file(chosen);
  }

  async function submit() {
    if (!file) return;
    await action.mutateAsync({ file, mode, after, autoHotspots: detect });
    onClose();
  }

  const submit_label = busy ? (action.progress < 1 ? `Uploading ${Math.round(action.progress * 100)}%` : "Starting…") : inserting ? "Add pages" : "Replace PDF";

  return (
    <Modal
      open
      title={inserting ? "Add pages" : "Replace PDF"}
      onClose={() => !busy && onClose()}
      width={540}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!file || busy || (inserting && !after_valid)} onClick={() => submit().catch(() => {})}>
            {submit_label}
          </Button>
        </>
      }
    >
      {!inserting && (
        <p className="text-sm text-muted">
          The new PDF&apos;s pages replace the current ones. Hotspots stay on the same page numbers; pages beyond the new page count are removed. The address stays the same, and readers keep
          the published version until you publish again.
        </p>
      )}

      <div className="flex items-center justify-between gap-3 rounded-md border-2 border-dashed border-line-strong p-3.5 text-sm">
        {file ? (
          <span>
            <b>{file.name}</b> · {format_bytes(file.size)}
          </span>
        ) : (
          <span className="text-muted">{inserting ? "Every page of the PDF is added." : "Choose the new PDF."}</span>
        )}
        <Button size="sm" onClick={() => file_input.current?.click()} disabled={busy}>
          {file ? "Change" : "Choose PDF"}
        </Button>
        <input
          ref={file_input}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {file_error && <FormError error={new Error(file_error)} />}
      {busy && <ProgressBar value={action.progress} label="Upload" />}
      <FormError error={action.error} />

      {inserting && (
        <>
          <RadioCards
            legend="Where"
            value={where}
            onChange={set_where}
            disabled={busy}
            options={[
              { value: "start", label: "At the start", description: "Before page 1" },
              { value: "after", label: "After a page", description: "Pick the page below" },
              { value: "end", label: "At the end", description: `After page ${publication.pageCount}` },
            ]}
          />
          {where === "after" && (
            <TextField
              label="After page"
              type="number"
              min={1}
              max={publication.pageCount}
              value={after_page}
              onChange={(event) => set_after_page(event.target.value)}
              disabled={busy}
              error={after_valid ? undefined : `Enter a page from 1 to ${publication.pageCount}`}
            />
          )}
        </>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{inserting ? "Hotspots for the new pages" : "Hotspots for pages that have none"}</h3>
        <DetectOptionsFields value={detect} onChange={set_detect} disabled={busy} />
      </div>
    </Modal>
  );
}
