import type { HotspotAction } from "@/types/overlay";
import { TextField } from "@/ui";

type PageAction = Extract<HotspotAction, { type: "page" }>;

/** Settings of a page-jump hotspot: which page it goes to. */
export function PageFields({ action, page_count, on_change }: { action: PageAction; page_count: number; on_change: (patch: Partial<PageAction>) => void }) {
  return <TextField label="Go to page" type="number" min={1} max={page_count} value={action.page} onChange={(event) => on_change({ page: Number(event.target.value) || 1 })} />;
}
