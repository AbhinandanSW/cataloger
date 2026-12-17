"use client";

import { Keyboard, Layers } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { cn } from "@/common/cn";
import { toSpreads } from "@/common/geometry";
import { ACTION_LABELS, hotspotIssue } from "@/common/hotspots";
import { useEditorStore } from "@/stores/use_editor_store";
import type { PublicationLayout } from "@/types/enums";
import type { Hotspot, HotspotAction } from "@/types/overlay";
import { Button, Kbd, Select, TextField } from "@/ui";
import { HOTSPOT_COLORS, HOTSPOT_ICONS, ISSUE_COLOR, colorVar } from "../hotspot_types";
import { CustomFields } from "./action_fields/custom_fields";
import { ExternalFields } from "./action_fields/external_fields";
import { ImageFields, SlideshowFields } from "./action_fields/image_fields";
import { LinkFields } from "./action_fields/link_fields";
import { PageFields } from "./action_fields/page_fields";
import { ProductFields } from "./action_fields/product_fields";
import { VideoFields } from "./action_fields/video_fields";

/** The right panel: the hotspots on screen, or the form of the selected one. Hidden on narrow screens. */
const PANEL = "hidden min-w-0 select-text flex-col gap-3.5 overflow-y-auto border-l border-line bg-surface px-[18px] pt-[18px] pb-4 min-[901px]:flex";

export function Properties({ page_count, layout }: { page_count: number; layout: PublicationLayout }) {
  const selected = useEditorStore((state) => state.selected);
  const hotspot = useEditorStore((state) => (state.selected ? state.overlays[state.selected.page]?.items.find((item) => item.id === state.selected!.id) : undefined));

  if (!selected || !hotspot) return <PageHotspots page_count={page_count} layout={layout} />;

  return <HotspotForm key={hotspot.id} page={selected.page} hotspot={hotspot} page_count={page_count} />;
}

const SHORTCUTS: { label: string; keys: ReactNode }[] = [
  { label: "Tools", keys: ["V", "P", "L", "J", "M"] },
  { label: "Delete · duplicate", keys: ["Del", "Ctrl+D"] },
  { label: "Undo · redo", keys: ["Ctrl+Z", "Ctrl+⇧+Z"] },
  { label: "Nudge", keys: ["←↑→↓", "+⇧"] },
  { label: "Zoom", keys: ["+", "−", "0"] },
];

/** Nothing selected: the hotspots on the pages on screen (click to select), and the shortcuts. */
function PageHotspots({ page_count, layout }: { page_count: number; layout: PublicationLayout }) {
  const pages = useEditorStore((state) => state.pages);
  const spread_index = useEditorStore((state) => state.spread);
  const overlays = useEditorStore((state) => state.overlays);
  const select = useEditorStore((state) => state.select);
  const spreads = useMemo(() => toSpreads(pages.length, layout), [pages.length, layout]);
  const on_screen = spreads[Math.min(spread_index, spreads.length - 1)] ?? [];
  const items = on_screen.flatMap((number) => (overlays[number]?.items ?? []).map((hotspot) => ({ page: number, hotspot })));
  const total = Object.values(overlays).reduce((sum, overlay) => sum + overlay.items.length, 0);

  return (
    <aside className={PANEL}>
      <div className="flex items-center gap-2">
        <Layers size={16} strokeWidth={1.9} aria-hidden="true" />
        <h2 className="flex-1 text-lg font-semibold">{on_screen.length > 1 ? `Pages ${on_screen.join("–")}` : `Page ${on_screen[0] ?? 1}`}</h2>
        <span className="min-w-[22px] rounded-full bg-surface-2 px-[7px] text-center text-2xs leading-5 text-muted">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col gap-1 rounded-xl border border-dashed border-line-strong p-4 text-sm">
          <b>No hotspots here yet</b>
          <p className="text-muted">Pick a tool on the left, then drag on the page. Or let ✦ Auto hotspots find links and products for you.</p>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {items.map(({ page, hotspot }) => {
            const Icon = HOTSPOT_ICONS[hotspot.action.type];
            const issue = hotspotIssue(hotspot, page_count);
            return (
              <li key={hotspot.id}>
                <button type="button" onClick={() => select({ page, id: hotspot.id })} className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border-0 bg-transparent px-2 py-[7px] text-left text-ink hover:bg-surface-2">
                  <span style={colorVar(HOTSPOT_COLORS[hotspot.action.type])} className="grid size-7 flex-none place-items-center rounded-lg bg-(--c)/14 text-(--c)">
                    <Icon size={14} strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-sm font-medium">{hotspot.label || ACTION_LABELS[hotspot.action.type]}</b>
                    <small style={issue ? colorVar(ISSUE_COLOR) : undefined} className={cn("text-2xs", issue ? "text-bad" : "text-muted")}>
                      {issue ?? `${ACTION_LABELS[hotspot.action.type]} · page ${page}`}
                    </small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-auto flex flex-col gap-2 rounded-xl bg-surface-2 p-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
          <Keyboard size={14} strokeWidth={1.9} aria-hidden="true" /> Shortcuts
        </span>
        <dl className="m-0 flex flex-col gap-1.5 text-xs">
          {SHORTCUTS.map((shortcut) => (
            <div key={shortcut.label} className="flex justify-between gap-2">
              <dt className="text-muted">{shortcut.label}</dt>
              <dd className="m-0 flex items-center gap-[3px]">
                {(shortcut.keys as string[]).map((keys) => (
                  <Kbd key={keys}>{keys}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="text-xs text-faint">
        {pages.length} pages · {total} hotspots in total
      </p>
    </aside>
  );
}

/** A hotspot is selected: its action type's settings, then label, marker and actions. */
function HotspotForm({ page, hotspot, page_count }: { page: number; hotspot: Hotspot; page_count: number }) {
  const { updateHotspot, setAction, removeHotspot, duplicateHotspot } = useEditorStore.getState();
  const issue = hotspotIssue(hotspot, page_count);
  const action = hotspot.action;
  const set = (patch: Partial<HotspotAction>) => setAction(page, hotspot.id, { ...action, ...patch } as HotspotAction);
  const shape = hotspot.shape.kind === "rect" ? hotspot.shape : null;

  return (
    <aside className={PANEL}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">{ACTION_LABELS[action.type]} hotspot</h2>
        <span className="text-sm text-muted">p.{page}</span>
      </div>
      {issue && <p className="rounded-md bg-warn-soft px-2.5 py-2 text-xs text-warn">{issue}</p>}

      {action.type === "link" && <LinkFields action={action} on_change={set} />}
      {action.type === "page" && <PageFields action={action} page_count={page_count} on_change={set} />}
      {action.type === "product" && <ProductFields action={action} on_change={set} />}
      {action.type === "image" && <ImageFields action={action} on_change={set} />}
      {action.type === "slideshow" && <SlideshowFields action={action} on_change={set} />}
      {action.type === "video" && <VideoFields action={action} on_change={set} />}
      {action.type === "external" && <ExternalFields action={action} on_change={set} />}
      {action.type === "custom" && <CustomFields action={action} on_change={set} />}

      <hr className="my-0.5 border-0 border-t border-line" />
      <TextField
        label="Label"
        hint="Used for analytics and screen readers"
        value={hotspot.label ?? ""}
        maxLength={200}
        onChange={(event) => updateHotspot(page, hotspot.id, { label: event.target.value || undefined })}
        placeholder={ACTION_LABELS[action.type]}
      />
      <Select
        label="Marker readers see"
        value={hotspot.style?.icon ?? "pulse"}
        onChange={(icon) => updateHotspot(page, hotspot.id, { style: { ...hotspot.style, icon } })}
        options={[
          { value: "pulse", label: "Pulsing dot" },
          { value: "tag", label: "Tag with label" },
          { value: "hidden", label: "None", description: "The area highlights on hover" },
        ]}
      />
      {shape && (
        <p className="text-sm text-muted">
          Position: x {(shape.x * 100).toFixed(1)}% · y {(shape.y * 100).toFixed(1)}% · {(shape.w * 100).toFixed(1)} × {(shape.h * 100).toFixed(1)}%
        </p>
      )}
      <div className="mt-auto flex gap-2">
        <Button size="sm" onClick={() => duplicateHotspot(page, hotspot.id)}>
          Duplicate
        </Button>
        <Button size="sm" variant="danger" onClick={() => removeHotspot(page, hotspot.id)}>
          Delete
        </Button>
      </div>
    </aside>
  );
}
