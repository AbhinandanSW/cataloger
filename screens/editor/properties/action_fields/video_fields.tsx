import type { HotspotAction } from "@/types/overlay";
import { Checkbox, Select, TextField } from "@/ui";
import { AssetField } from "./image_fields";

type VideoAction = Extract<HotspotAction, { type: "video" }>;

/** Settings of a video hotspot: a link or an uploaded file, where it plays, and autoplay. */
export function VideoFields({ action, on_change }: { action: VideoAction; on_change: (patch: Partial<VideoAction>) => void }) {
  return (
    <>
      <Select
        label="Video from"
        value={action.source === "upload" ? "upload" : "link"}
        onChange={(value) => on_change(value === "upload" ? { source: "upload", url: undefined } : { source: "youtube", assetId: undefined })}
        options={[
          { value: "link", label: "YouTube, Vimeo or a link" },
          { value: "upload", label: "Media library", description: "An MP4 you uploaded" },
        ]}
      />
      {action.source === "upload" ? (
        <AssetField kind="video" asset_id={action.assetId ?? ""} on_change={(assetId) => on_change({ assetId })} />
      ) : (
        <TextField
          label="Video link"
          hint="YouTube, Vimeo or a direct .mp4 address"
          value={action.url ?? ""}
          onChange={(event) => on_change({ url: event.target.value, source: /vimeo/i.test(event.target.value) ? "vimeo" : "youtube" })}
          placeholder="https://www.youtube.com/watch?v=…"
        />
      )}
      <Select
        label="Play"
        value={action.display}
        onChange={(display) => on_change({ display })}
        options={[
          { value: "popup", label: "In a popup" },
          { value: "inline", label: "On the page" },
        ]}
      />
      <Checkbox label="Autoplay (muted)" checked={action.autoplay} onChange={(event) => on_change({ autoplay: event.target.checked })} />
    </>
  );
}
