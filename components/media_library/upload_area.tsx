"use client";

import { useId, useState, type DragEvent, type ReactNode } from "react";
import { FormError } from "@/components/form_error";
import { IMAGE_ACCEPT, VIDEO_ACCEPT, useUploadAssets } from "@/hooks/queries/use_assets";
import type { AssetItem } from "@/types/api";
import { cn } from "@/common/cn";
import { ProgressBar } from "@/ui";

export type AssetKind = "image" | "video";

type UploadAreaProps = {
  ws: string;
  kind?: AssetKind;
  onUploaded?: (items: AssetItem[]) => void;
  /** Renders the area's content; `open_files` opens the file chooser. */
  children: (open_files: () => void, busy: boolean) => ReactNode;
};

/** Wraps content so files can be dropped anywhere on it, and offers a file chooser. */
export function UploadArea({ ws, kind, onUploaded, children }: UploadAreaProps) {
  const upload = useUploadAssets(ws);
  // Found by id, not a ref, because children() runs during render.
  const input_id = useId();
  const [dragging_over, set_dragging_over] = useState(false);
  const accept = kind === "image" ? IMAGE_ACCEPT : kind === "video" ? VIDEO_ACCEPT : `${IMAGE_ACCEPT},${VIDEO_ACCEPT}`;

  const open_files = () => document.getElementById(input_id)?.click();

  const send = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (files.length) upload.mutateAsync(files).then((items) => onUploaded?.(items), () => {});
  };

  const handle_drop = (event: DragEvent) => {
    event.preventDefault();
    set_dragging_over(false);
    send(event.dataTransfer.files);
  };

  return (
    <div
      className={cn("relative flex min-h-[120px] flex-col gap-3", dragging_over && "rounded-md outline-2 outline-offset-[6px] outline-accent outline-dashed")}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        set_dragging_over(true);
      }}
      onDragLeave={(event) => event.currentTarget === event.target && set_dragging_over(false)}
      onDrop={handle_drop}
    >
      {children(open_files, upload.isPending)}
      {upload.isPending && <ProgressBar value={upload.progress} label="Uploading" />}
      <FormError error={upload.error} />

      {dragging_over && (
        <div className="pointer-events-none absolute inset-0 z-[2] grid place-items-center rounded-md bg-accent-soft/85 font-bold text-accent">
          Drop to add to the media library
        </div>
      )}

      <input
        id={input_id}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={(event) => {
          send(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
}
