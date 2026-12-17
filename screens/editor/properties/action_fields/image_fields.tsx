"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { MediaPicker } from "@/components/media_library";
import { useAssets } from "@/hooks/queries/use_assets";
import type { HotspotAction } from "@/types/overlay";
import { Button, Select, TextField } from "@/ui";
import { PanelField, ROW_CLASS, RowButtons, swap } from "../field";

type ImageAction = Extract<HotspotAction, { type: "image" }>;
type SlideshowAction = Extract<HotspotAction, { type: "slideshow" }>;

const THUMB_CLASS = "grid size-10 flex-none place-items-center overflow-hidden rounded-md bg-accent-soft text-accent";
const NAME_CLASS = "min-w-0 flex-1 truncate text-xs";

/** One asset with a thumbnail and a "Choose…" button that opens the media library. */
export function AssetField({ kind, asset_id, on_change }: { kind: "image" | "video"; asset_id: string; on_change: (id: string) => void }) {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const assets = useAssets(ws, { kind });
  const [picking, set_picking] = useState(false);
  const item = assets.data?.find((asset) => asset.id === asset_id);

  return (
    <PanelField label={kind === "image" ? "Image" : "Video file"}>
      <div className={ROW_CLASS}>
        <span className={THUMB_CLASS}>
          {item?.thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- thumbnail from our API
            <img src={item.thumbUrl} alt="" className="size-full object-cover" />
          ) : item ? (
            <b>▶</b>
          ) : null}
        </span>
        <span className={NAME_CLASS}>{item?.fileName ?? (asset_id ? "Missing from the library" : "None chosen")}</span>
        <Button size="sm" onClick={() => set_picking(true)}>
          {asset_id ? "Change…" : "Choose…"}
        </Button>
      </div>
      {picking && <MediaPicker ws={ws} open kind={kind} initial={asset_id ? [asset_id] : []} onClose={() => set_picking(false)} onPick={([id]) => on_change(id)} />}
    </PanelField>
  );
}

/** Settings of an image hotspot: the picture, how it shows, and its description. */
export function ImageFields({ action, on_change }: { action: ImageAction; on_change: (patch: Partial<ImageAction>) => void }) {
  return (
    <>
      <AssetField kind="image" asset_id={action.assetId} on_change={(assetId) => on_change({ assetId })} />
      <Select
        label="Show"
        value={action.display}
        onChange={(display) => on_change({ display })}
        options={[
          { value: "click", label: "Large, when clicked", description: "Readers click the area to open the image" },
          { value: "embed", label: "On the page", description: "The image fills the hotspot area" },
          { value: "both", label: "On the page, larger when clicked" },
        ]}
      />
      <TextField
        label="Description"
        hint="For screen readers and when the image cannot load"
        value={action.alt}
        maxLength={300}
        onChange={(event) => on_change({ alt: event.target.value })}
        placeholder="Linen sofa in a sunny living room"
      />
    </>
  );
}

/** Settings of a slideshow hotspot: the ordered pictures and the time between them. */
export function SlideshowFields({ action, on_change }: { action: SlideshowAction; on_change: (patch: Partial<SlideshowAction>) => void }) {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const assets = useAssets(ws, { kind: "image" });
  const [picking, set_picking] = useState(false);
  const by_id = new Map((assets.data ?? []).map((asset) => [asset.id, asset]));
  const ids = action.assetIds;

  return (
    <>
      <PanelField label={`Images · ${ids.length} of 10`}>
        {ids.length > 0 && (
          <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
            {ids.map((id, index) => {
              const item = by_id.get(id);
              return (
                <li key={id} className={ROW_CLASS}>
                  <span className={THUMB_CLASS}>
                    {item?.thumbUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- thumbnail from our API
                      <img src={item.thumbUrl} alt="" className="size-full object-cover" />
                    )}
                  </span>
                  <span className={NAME_CLASS}>{item?.fileName ?? "Missing from the library"}</span>
                  <RowButtons
                    move_label="Move up"
                    remove_label="Remove"
                    can_move_up={index > 0}
                    on_move_up={() => on_change({ assetIds: swap(ids, index, index - 1) })}
                    on_remove={() => on_change({ assetIds: ids.filter((other) => other !== id) })}
                  />
                </li>
              );
            })}
          </ol>
        )}
        <div>
          <Button size="sm" onClick={() => set_picking(true)}>
            {ids.length ? "Change images…" : "Choose images…"}
          </Button>
        </div>
      </PanelField>
      <Select
        label="Next image every"
        value={String(action.intervalMs)}
        onChange={(value) => on_change({ intervalMs: Number(value) })}
        options={["2000", "3000", "4000", "5000", "8000"].map((value) => ({ value, label: `${Number(value) / 1000} seconds` }))}
      />
      {picking && <MediaPicker ws={ws} open kind="image" multiple initial={ids} onClose={() => set_picking(false)} onPick={(picked) => on_change({ assetIds: picked.slice(0, 10) })} />}
    </>
  );
}
