import type { HotspotAction } from "@/types/overlay";
import { Checkbox, TextField } from "@/ui";

type LinkAction = Extract<HotspotAction, { type: "link" }>;

/** Settings of a link hotspot: the address and whether it opens in a new tab. */
export function LinkFields({ action, on_change }: { action: LinkAction; on_change: (patch: Partial<LinkAction>) => void }) {
  return (
    <>
      <TextField label="Address" hint="https://…, mailto:name@shop.com or tel:+31…" value={action.url} onChange={(event) => on_change({ url: event.target.value })} placeholder="https://shop.example/product" />
      <Checkbox label="Open in a new tab" checked={action.newTab} onChange={(event) => on_change({ newTab: event.target.checked })} />
    </>
  );
}
