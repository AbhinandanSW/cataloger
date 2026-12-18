"use client";

import { useRef, type FormEvent } from "react";
import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { format_bytes } from "@/common/format";
import type { FeedSourceType } from "@/types/enums";
import { Button, RadioCards, Select, TextField } from "@/ui";

export type SourceKind = "url" | "file";

const FORMAT_OPTIONS: { value: FeedSourceType; label: string }[] = [
  { value: "tsv", label: "TSV (tab separated)" },
  { value: "csv", label: "CSV (comma separated)" },
  { value: "xml", label: "XML (Google Shopping)" },
];

type SourceStepProps = {
  kind: SourceKind;
  onKindChange: (kind: SourceKind) => void;
  url: string;
  onUrlChange: (url: string) => void;
  file: File | null;
  onFileChange: (file: File) => void;
  format: FeedSourceType;
  onFormatChange: (format: FeedSourceType) => void;
  reading: boolean;
  read: boolean;
  error: unknown;
  onRead: () => void;
};

/** Step 1: a feed URL or an uploaded file, and its format. */
export function SourceStep(props: SourceStepProps) {
  const { kind, url, file, format, reading, read, error } = props;
  const file_input = useRef<HTMLInputElement>(null);
  const can_read = kind === "url" ? /^https?:\/\/\S+$/i.test(url.trim()) : Boolean(file);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    props.onRead();
  };

  return (
    <SectionCard title="Where is your feed?">
      <RadioCards
        legend="Feed source"
        value={kind}
        disabled={reading}
        onChange={props.onKindChange}
        options={[
          { value: "url", label: "Feed URL", description: "We fetch it on a schedule. Works with Google Shopping, Channable, Google Sheets (CSV export link)." },
          { value: "file", label: "Upload a file", description: "CSV, TSV or XML. Upload a new file whenever products change." },
        ]}
      />

      <form onSubmit={submit} className="flex flex-wrap items-end gap-2.5">
        {kind === "url" ? (
          <TextField className="min-w-[260px] flex-1" label="Feed URL" placeholder="https://shop.example.com/feeds/google.xml" value={url} onChange={(event) => props.onUrlChange(event.target.value)} />
        ) : (
          <div className="flex min-w-[260px] flex-1 flex-col gap-1.5">
            <span className="text-sm font-semibold">Feed file</span>
            <button
              type="button"
              onClick={() => file_input.current?.click()}
              disabled={reading}
              className="h-[38px] cursor-pointer rounded-md border-[1.5px] border-dashed border-line-strong bg-surface-2 px-3 text-left text-muted hover:border-accent hover:text-accent"
            >
              {file ? (
                <>
                  <b className="text-ink">{file.name}</b> <small>{format_bytes(file.size)} · change</small>
                </>
              ) : (
                "Choose a CSV, TSV or XML file…"
              )}
            </button>
            <input
              ref={file_input}
              type="file"
              hidden
              accept=".csv,.tsv,.txt,.xml,text/csv,text/tab-separated-values,application/xml,text/xml"
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                if (chosen) props.onFileChange(chosen);
                event.target.value = "";
              }}
            />
          </div>
        )}
        <Select className="w-[210px]" label="Format" value={format} onChange={props.onFormatChange} options={FORMAT_OPTIONS} />
        <Button type="submit" variant="primary" disabled={!can_read || reading}>
          {reading ? "Reading…" : read ? "Read again" : "Read feed"}
        </Button>
      </form>

      <FormError error={error} />
    </SectionCard>
  );
}
