"use client";

import { Copy, Maximize, MousePointer2, Redo2, Trash2, Undo2, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useStore } from "zustand";
import { cn } from "@/common/cn";
import { ACTION_LABELS } from "@/common/hotspots";
import { useEditorStore, type Tool } from "@/stores/use_editor_store";
import { Kbd } from "@/ui";
import { HOTSPOT_COLORS, HOTSPOT_ICONS, color_var } from "./hotspot_types";
import type { useZoom } from "./stage/use_zoom";

type ToolItem = { tool: Tool; label: string; help: string; key: string; icon: LucideIcon };

/** The tools in groups: selecting, shopping and navigation, media, everything else. */
const TOOL_GROUPS: ToolItem[][] = [
  [{ tool: "select", label: "Select", help: "Select, move and resize hotspots", key: "V", icon: MousePointer2 }],
  [
    { tool: "product", label: "Product", help: "Shoppable product from your feed", key: "P", icon: HOTSPOT_ICONS.product },
    { tool: "link", label: "Link", help: "Web address, email or phone", key: "L", icon: HOTSPOT_ICONS.link },
    { tool: "page", label: "Page jump", help: "Go to another page", key: "J", icon: HOTSPOT_ICONS.page },
  ],
  [
    { tool: "video", label: "Video", help: "YouTube, Vimeo or an upload", key: "M", icon: HOTSPOT_ICONS.video },
    { tool: "image", label: "Image", help: "Picture in a lightbox or on the page", key: "I", icon: HOTSPOT_ICONS.image },
    { tool: "slideshow", label: "Slideshow", help: "Several pictures that rotate", key: "S", icon: HOTSPOT_ICONS.slideshow },
  ],
  [
    { tool: "external", label: "Web page", help: "Another site in a pop-up", key: "X", icon: HOTSPOT_ICONS.external },
    { tool: "custom", label: "Custom", help: "An event for your own code", key: "C", icon: HOTSPOT_ICONS.custom },
  ],
];

const ICON_BUTTON =
  "group relative grid size-10 flex-none cursor-pointer place-items-center rounded-xl border-0 bg-transparent text-muted transition-colors not-disabled:hover:bg-surface-2 not-disabled:hover:text-ink disabled:cursor-default disabled:text-faint/60 [@media(max-height:640px)]:size-9";

const Divider = () => <span aria-hidden="true" className="mx-1 h-6 w-px flex-none bg-line" />;

/** A tooltip above a bar button: name, key and what it does. */
function Tip({ label, keys, help }: { label: string; keys?: string; help?: string }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute bottom-[calc(100%+10px)] left-1/2 z-10 grid w-max max-w-[220px] -translate-x-1/2 translate-y-1 grid-cols-[1fr_auto] gap-x-2.5 gap-y-0.5 rounded-[10px] bg-ink px-2.5 py-2 text-left text-white opacity-0 shadow-float transition group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
    >
      <b className="text-[12.5px] font-semibold">{label}</b>
      {keys && (
        <Kbd tone="dark" className="col-start-2 row-start-1">
          {keys}
        </Kbd>
      )}
      {help && <small className="col-span-full text-2xs text-white/70">{help}</small>}
    </span>
  );
}

function BarButton({ label, keys, help, onClick, disabled, pressed, danger, children }: { label: string; keys?: string; help?: string; onClick: () => void; disabled?: boolean; pressed?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={keys ? `${label} (${keys})` : label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(ICON_BUTTON, pressed && "bg-ink text-white not-disabled:hover:bg-ink not-disabled:hover:text-white", danger && "not-disabled:hover:bg-bad-soft not-disabled:hover:text-bad")}
    >
      {children}
      <Tip label={label} keys={keys} help={help} />
    </button>
  );
}

/**
 * The editor's action bar, floating under the pages: hotspot tools, undo and redo, zoom, and
 * (with a hotspot selected) what it is plus duplicate and delete.
 */
export function ActionBar({ zoom }: { zoom: ReturnType<typeof useZoom> }) {
  const tool = useEditorStore((state) => state.tool);
  const set_tool = useEditorStore((state) => state.setTool);
  const selected = useEditorStore((state) => state.selected);
  const hotspot = useEditorStore((state) => (state.selected ? state.overlays[state.selected.page]?.items.find((item) => item.id === state.selected!.id) : undefined));
  const { undo, redo, pastStates, futureStates } = useStore(useEditorStore.temporal);
  const { duplicateHotspot, removeHotspot } = useEditorStore.getState();
  const SelectedIcon = hotspot ? HOTSPOT_ICONS[hotspot.action.type] : null;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-3 flex justify-center px-3">
      <div
        role="toolbar"
        aria-label="Hotspot actions"
        className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-0.5 rounded-2xl border border-line bg-surface/95 p-1.5 shadow-float backdrop-blur"
      >
        {TOOL_GROUPS.map((group, index) => (
          <div key={index} role="group" className="flex items-center gap-0.5">
            {index > 0 && <Divider />}
            {group.map((item) => (
              <BarButton key={item.tool} label={item.label} keys={item.key} help={item.help} pressed={tool === item.tool} onClick={() => set_tool(item.tool)}>
                <item.icon size={18} strokeWidth={1.8} aria-hidden="true" />
              </BarButton>
            ))}
          </div>
        ))}

        <Divider />
        <BarButton label="Undo" keys="Ctrl+Z" onClick={() => undo()} disabled={pastStates.length === 0}>
          <Undo2 size={18} strokeWidth={1.8} aria-hidden="true" />
        </BarButton>
        <BarButton label="Redo" keys="Ctrl+⇧+Z" onClick={() => redo()} disabled={futureStates.length === 0}>
          <Redo2 size={18} strokeWidth={1.8} aria-hidden="true" />
        </BarButton>

        <Divider />
        <div role="group" aria-label="Zoom" className="flex items-center gap-0.5">
          <BarButton label="Zoom out" keys="−" onClick={zoom.zoomOut} disabled={!zoom.canZoomOut}>
            <ZoomOut size={17} strokeWidth={1.8} aria-hidden="true" />
          </BarButton>
          <button type="button" onClick={zoom.fit} title="Fit to window (0)" className="h-10 min-w-[54px] flex-none cursor-pointer rounded-xl border-0 bg-transparent px-1 text-xs font-semibold text-ink tabular-nums hover:bg-surface-2">
            {Math.round(zoom.zoom * 100)}%
          </button>
          <BarButton label="Zoom in" keys="+" onClick={zoom.zoomIn} disabled={!zoom.canZoomIn}>
            <ZoomIn size={17} strokeWidth={1.8} aria-hidden="true" />
          </BarButton>
          <BarButton label="Fit to window" keys="0" onClick={zoom.fit}>
            <Maximize size={16} strokeWidth={1.8} aria-hidden="true" />
          </BarButton>
        </div>

        {selected && hotspot && SelectedIcon && (
          <>
            <Divider />
            <span style={color_var(HOTSPOT_COLORS[hotspot.action.type])} className="flex h-10 flex-none items-center gap-2 rounded-xl bg-surface-2 pr-3 pl-1.5 text-xs font-semibold whitespace-nowrap">
              <span className="grid size-7 place-items-center rounded-lg bg-(--c)/15 text-(--c)">
                <SelectedIcon size={15} strokeWidth={2} aria-hidden="true" />
              </span>
              <span className="max-w-[140px] truncate">{hotspot.label || ACTION_LABELS[hotspot.action.type]}</span>
              <span className="font-normal text-muted">p.{selected.page}</span>
            </span>
            <BarButton label="Duplicate" keys="Ctrl+D" onClick={() => duplicateHotspot(selected.page, hotspot.id)}>
              <Copy size={17} strokeWidth={1.8} aria-hidden="true" />
            </BarButton>
            <BarButton label="Delete" keys="Del" danger onClick={() => removeHotspot(selected.page, hotspot.id)}>
              <Trash2 size={17} strokeWidth={1.8} aria-hidden="true" />
            </BarButton>
          </>
        )}
      </div>
    </div>
  );
}
