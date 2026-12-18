"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { format_bytes, time_ago } from "@/common/format";
import { useDeleteAsset, useRenameAsset } from "@/hooks/queries/use_assets";
import { useCopyToClipboard } from "@/hooks/use_copy_to_clipboard";
import type { AssetItem } from "@/types/api";
import { Button, TextField } from "@/ui";

type AssetDetailsProps = { ws: string; item: AssetItem; canEdit: boolean; onClose: () => void };

/** One file of the media library: preview, details, rename and delete. */
export function AssetDetails({ ws, item, canEdit, onClose }: AssetDetailsProps) {
  const [name, set_name] = useState(item.fileName);
  const [confirming, set_confirming] = useState(false);
  const rename = useRenameAsset(ws);
  const remove = useDeleteAsset(ws);
  const link = useCopyToClipboard();
  const new_name = name.trim();

  const footer = !canEdit ? (
    <Button onClick={onClose}>Close</Button>
  ) : confirming ? (
    <>
      <span className="mr-auto text-sm font-semibold text-bad">Delete this file for good?</span>
      <Button onClick={() => set_confirming(false)}>Keep</Button>
      <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutateAsync(item.id).then(onClose, () => set_confirming(false))}>
        {remove.isPending ? "Deleting…" : "Delete"}
      </Button>
    </>
  ) : (
    <>
      <Button variant="danger" onClick={() => set_confirming(true)} className="mr-auto">
        Delete…
      </Button>
      <Button onClick={onClose}>Close</Button>
      <Button variant="primary" disabled={!new_name || new_name === item.fileName || rename.isPending} onClick={() => rename.mutate({ id: item.id, fileName: new_name })}>
        Save name
      </Button>
    </>
  );

  const facts = [
    { label: "Type", value: item.kind === "image" ? "Image" : "Video" },
    ...(item.width ? [{ label: "Size", value: `${item.width} × ${item.height}` }] : []),
    { label: "File", value: format_bytes(item.size) },
    { label: "Added", value: time_ago(new Date(item.createdAt)) },
  ];

  return (
    <Modal open title={item.fileName} onClose={onClose} width={720} footer={footer}>
      <div className="grid max-h-[46vh] place-items-center overflow-hidden rounded-md bg-[repeating-conic-gradient(var(--color-surface-2)_0_25%,var(--color-surface)_0_50%)] bg-[length:16px_16px]">
        {item.kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- asset from our API
          <img src={item.url} alt="" className="block max-h-[46vh] max-w-full" />
        ) : (
          <video src={item.url} controls playsInline preload="metadata" className="block max-h-[46vh] max-w-full" />
        )}
      </div>

      <dl className="m-0 grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2.5 text-sm">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="text-xs text-muted">{fact.label}</dt>
            <dd className="mt-0.5 font-semibold">{fact.value}</dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted">Link</dt>
          <dd className="mt-0.5">
            <Button variant="link" className="text-sm font-semibold" onClick={() => link.copy(new URL(item.url, window.location.origin).href)}>
              {link.copied ? "Copied" : "Copy file link"}
            </Button>
          </dd>
        </div>
      </dl>

      {canEdit && <TextField label="Name" value={name} onChange={(event) => set_name(event.target.value)} maxLength={200} />}
      <FormError error={rename.error ?? remove.error} />
    </Modal>
  );
}
