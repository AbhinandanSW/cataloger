import type { HotspotAction } from "@/types/overlay";
import { TextField } from "@/ui";

type ExternalAction = Extract<HotspotAction, { type: "external" }>;

const to_size = (value: string) => (value ? Number(value) : undefined);

/** Settings of a web-page hotspot: the address shown in a lightbox and its largest size. */
export function ExternalFields({ action, on_change }: { action: ExternalAction; on_change: (patch: Partial<ExternalAction>) => void }) {
  return (
    <>
      <TextField label="Page to show" hint="Shown in a lightbox. Some sites block this." value={action.url} onChange={(event) => on_change({ url: event.target.value })} placeholder="https://forms.example/signup" />
      <div className="grid grid-cols-2 gap-2">
        <TextField label="Max width (px)" type="number" min={200} value={action.maxWidth ?? ""} onChange={(event) => on_change({ maxWidth: to_size(event.target.value) })} />
        <TextField label="Max height (px)" type="number" min={200} value={action.maxHeight ?? ""} onChange={(event) => on_change({ maxHeight: to_size(event.target.value) })} />
      </div>
    </>
  );
}
