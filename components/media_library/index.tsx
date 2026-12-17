"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { useAssets } from "@/hooks/queries/use_assets";
import { useDebouncedValue } from "@/hooks/use_debounced_value";
import type { AssetItem } from "@/types/api";
import { Button, SearchInput } from "@/ui";
import { AssetTile } from "./asset_tile";
import { UploadArea, type AssetKind } from "./upload_area";

export { AssetTile } from "./asset_tile";
export { UploadArea } from "./upload_area";

type MediaPickerProps = {
  ws: string;
  open: boolean;
  kind: AssetKind;
  /** Pick several; their order is the order they were clicked (for slideshows). */
  multiple?: boolean;
  initial?: string[];
  title?: string;
  onClose: () => void;
  onPick: (ids: string[], items: AssetItem[]) => void;
};

/** Choose one or several images or videos from the workspace library, or upload new ones here. */
export function MediaPicker({ ws, open, kind, multiple = false, initial = [], title, onClose, onPick }: MediaPickerProps) {
  const [search, set_search] = useState("");
  const term = useDebouncedValue(search.trim(), 200);
  const assets = useAssets(ws, { kind, q: term || undefined });
  const [picked, set_picked] = useState<string[]>(initial);
  const items = assets.data ?? [];
  const items_by_id = new Map(items.map((item) => [item.id, item]));
  const noun = kind === "image" ? "images" : "videos";

  const toggle = (id: string) => {
    if (!multiple) return set_picked([id]);
    set_picked(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]);
  };

  const use_picked = () => {
    onPick(picked, picked.flatMap((id) => items_by_id.get(id) ?? []));
    onClose();
  };

  const add_uploaded = (created: AssetItem[]) => set_picked(multiple ? [...picked, ...created.map((item) => item.id)] : [created[0].id]);

  return (
    <Modal
      open={open}
      title={title ?? (kind === "image" ? (multiple ? "Choose images" : "Choose an image") : "Choose a video")}
      onClose={onClose}
      width={760}
      footer={
        <>
          <span className="mr-auto text-[12.5px] text-muted">{multiple ? `${picked.length} selected, in this order` : ""}</span>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={picked.length === 0} onClick={use_picked}>
            {multiple ? "Use selected" : "Use this"}
          </Button>
        </>
      }
    >
      <UploadArea ws={ws} kind={kind} onUploaded={add_uploaded}>
        {(open_files, busy) => (
          <>
            <div className="flex gap-2">
              <SearchInput placeholder="Search by file name" aria-label="Search media" value={search} onChange={(event) => set_search(event.target.value)} className="w-auto flex-1" />
              <Button size="sm" variant="primary" onClick={open_files} disabled={busy}>
                {busy ? "Uploading…" : kind === "image" ? "Upload images" : "Upload video"}
              </Button>
            </div>

            {items.length === 0 && !assets.isPending ? (
              <p className="rounded-md border-2 border-dashed border-line-strong px-3 py-8 text-center text-sm text-muted">
                {term ? "Nothing matches." : `No ${noun} yet. Upload some, or drop files here.`}
              </p>
            ) : (
              <div className="grid max-h-[52vh] grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3 overflow-auto p-0.5">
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
