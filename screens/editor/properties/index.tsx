"use client";

import { Keyboard, Layers, PanelRightClose } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { cn } from "@/common/cn";
import { to_spreads } from "@/common/geometry";
import { ACTION_LABELS, hotspot_issue } from "@/common/hotspots";
import { useEditorStore } from "@/stores/use_editor_store";
import type { PublicationLayout } from "@/types/enums";
import type { Hotspot, HotspotAction } from "@/types/overlay";
import { Kbd, Select, TextField } from "@/ui";
import { HOTSPOT_COLORS, HOTSPOT_ICONS, ISSUE_COLOR, color_var } from "../hotspot_types";
import { CustomFields } from "./action_fields/custom_fields";
import { ExternalFields } from "./action_fields/external_fields";
import { ImageFields, SlideshowFields } from "./action_fields/image_fields";
import { LinkFields } from "./action_fields/link_fields";
import { PageFields } from "./action_fields/page_fields";
import { ProductFields } from "./action_fields/product_fields";
import { VideoFields } from "./action_fields/video_fields";

/** The right panel: the hotspots on screen, or the form of the selected one. Hidden on narrow screens. */
const PANEL = "hidden w-[340px] min-w-0 flex-none select-text flex-col overflow-y-auto border-l border-line bg-surface min-[901px]:flex";

/** Closes the panel (it comes back with the button over the pages, or when a hotspot is selected). */
function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} aria-label="Close the panel" title="Close the panel" className="grid size-8 flex-none cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-muted hover:bg-surface-2 hover:text-ink">
      <PanelRightClose size={17} strokeWidth={1.8} />
    </button>
  );
}

/** A titled block of the panel, separated by a line. */
function Section({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-3 border-b border-line px-5 py-4 last:border-b-0", className)}>
      {title && <h3 className="text-2xs font-semibold tracking-[0.08em] text-faint uppercase">{title}</h3>}
      {children}
    </section>
  );
}

export function Properties({ page_count, layout, onClose }: { page_count: number; layout: PublicationLayout; onClose: () => void }) {
  const selected = useEditorStore((state) => state.selected);
  const hotspot = useEditorStore((state) => (state.selected ? state.overlays[state.selected.page]?.items.find((item) => item.id === state.selected!.id) : undefined));

  if (!selected || !hotspot) return <PageHotspots page_count={page_count} layout={layout} onClose={onClose} />;

  return <HotspotForm key={hotspot.id} page={selected.page} hotspot={hotspot} page_count={page_count} onClose={onClose} />;
}

const SHORTCUTS: { label: string; keys: ReactNode }[] = [
  { label: "Tools", keys: ["V", "P", "L", "J", "M"] },
  { label: "Delete · duplicate", keys: ["Del", "Ctrl+D"] },
  { label: "Undo · redo", keys: ["Ctrl+Z", "Ctrl+⇧+Z"] },
  { label: "Nudge", keys: ["←↑→↓", "+⇧"] },
  { label: "Zoom", keys: ["+", "−", "0"] },
];

/** Nothing selected: the hotspots on the pages on screen (click to select), and the shortcuts. */
function PageHotspots({ page_count, layout, onClose }: { page_count: number; layout: PublicationLayout; onClose: () => void }) {
  const pages = useEditorStore((state) => state.pages);
  const spread_index = useEditorStore((state) => state.spread);
  const overlays = useEditorStore((state) => state.overlays);
  const select = useEditorStore((state) => state.select);
  const spreads = useMemo(() => to_spreads(pages.length, layout), [pages.length, layout]);
  const on_screen = spreads[Math.min(spread_index, spreads.length - 1)] ?? [];
  const items = on_screen.flatMap((number) => (overlays[number]?.items ?? []).map((hotspot) => ({ page: number, hotspot })));
  const total = Object.values(overlays).reduce((sum, overlay) => sum + overlay.items.length, 0);

  return (
    <aside className={PANEL}>
      <Section>
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-ink text-white">
            <Layers size={15} strokeWidth={2} aria-hidden="true" />
          </span>
          <h2 className="flex-1 text-lg font-semibold">{on_screen.length > 1 ? `Pages ${on_screen.join("–")}` : `Page ${on_screen[0] ?? 1}`}</h2>
          <span className="min-w-[24px] rounded-full bg-orange px-[7px] text-center text-2xs leading-5 font-semibold text-white">{items.length}</span>
          <CloseButton onClose={onClose} />
        </div>
      </Section>
      <Section title="Hotspots on screen" className="flex-1">

      {items.length === 0 ? (
        <div className="flex flex-col gap-1 rounded-xl border border-dashed border-line-strong p-4 text-sm">
          <b>No hotspots here yet</b>
          <p className="text-muted">Pick a tool in the bar under the pages, then drag on the page. Or let ✦ Auto hotspots find links and products for you.</p>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {items.map(({ page, hotspot }) => {
            const Icon = HOTSPOT_ICONS[hotspot.action.type];
            const issue = hotspot_issue(hotspot, page_count);
            return (
              <li key={hotspot.id}>
                <button type="button" onClick={() => select({ page, id: hotspot.id })} className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border-0 bg-transparent px-2 py-[7px] text-left text-ink hover:bg-surface-2">
                  <span style={color_var(HOTSPOT_COLORS[hotspot.action.type])} className="grid size-7 flex-none place-items-center rounded-lg bg-(--c)/14 text-(--c)">
                    <Icon size={14} strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-sm font-medium">{hotspot.label || ACTION_LABELS[hotspot.action.type]}</b>
                    <small style={issue ? color_var(ISSUE_COLOR) : undefined} className={cn("text-2xs", issue ? "text-bad" : "text-muted")}>
                      {issue ?? `${ACTION_LABELS[hotspot.action.type]} · page ${page}`}
                    </small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </Section>

      <Section title="Shortcuts">
      <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
          <Keyboard size={14} strokeWidth={1.9} aria-hidden="true" /> Keyboard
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
      </Section>
    </aside>
  );
}

/** A hotspot is selected: its action type's settings, then label, marker and actions. */
function HotspotForm({ page, hotspot, page_count, onClose }: { page: number; hotspot: Hotspot; page_count: number; onClose: () => void }) {
  const { updateHotspot, setAction } = useEditorStore.getState();
  const issue = hotspot_issue(hotspot, page_count);
  const action = hotspot.action;
  const set = (patch: Partial<HotspotAction>) => setAction(page, hotspot.id, { ...action, ...patch } as HotspotAction);
  const shape = hotspot.shape.kind === "rect" ? hotspot.shape : null;

  const Icon = HOTSPOT_ICONS[action.type];

  return (
    <aside className={PANEL}>
      <Section>
        <div className="flex items-center gap-2.5">
          <span style={color_var(HOTSPOT_COLORS[action.type])} className="grid size-8 place-items-center rounded-lg bg-(--c)/14 text-(--c)">
            <Icon size={16} strokeWidth={2} aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col leading-tight">
            <h2 className="text-lg font-semibold">{ACTION_LABELS[action.type]} hotspot</h2>
            <span className="text-xs text-muted">Page {page}</span>
          </div>
          <CloseButton onClose={onClose} />
        </div>
        {issue && <p className="rounded-md bg-warn-soft px-2.5 py-2 text-xs text-warn">{issue}</p>}
      </Section>

      <Section title="Action">
        {action.type === "link" && <LinkFields action={action} on_change={set} />}
        {action.type === "page" && <PageFields action={action} page_count={page_count} on_change={set} />}
        {action.type === "product" && <ProductFields action={action} on_change={set} />}
        {action.type === "image" && <ImageFields action={action} on_change={set} />}
        {action.type === "slideshow" && <SlideshowFields action={action} on_change={set} />}
        {action.type === "video" && <VideoFields action={action} on_change={set} />}
        {action.type === "external" && <ExternalFields action={action} on_change={set} />}
        {action.type === "custom" && <CustomFields action={action} on_change={set} />}
      </Section>

      <Section title="Appearance">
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
      </Section>

      {shape && (
        <Section title="Position">
          <dl className="m-0 grid grid-cols-4 gap-1.5 text-center">
            {[
              ["X", shape.x],
              ["Y", shape.y],
              ["W", shape.w],
              ["H", shape.h],
            ].map(([name, value]) => (
              <div key={name as string} className="rounded-lg bg-surface-2 px-1 py-1.5">
                <dt className="text-2xs text-faint">{name}</dt>
                <dd className="m-0 text-xs font-semibold tabular-nums">{((value as number) * 100).toFixed(1)}%</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-faint">Drag the hotspot to move it; arrow keys nudge it. Duplicate and delete are in the bar under the pages.</p>
        </Section>
      )}
    </aside>
  );
}
