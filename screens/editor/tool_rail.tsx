"use client";

import { MousePointer2, type LucideIcon } from "lucide-react";
import { cn } from "@/common/cn";
import { useEditorStore, type Tool } from "@/stores/use_editor_store";
import { Kbd } from "@/ui";
import { HOTSPOT_ICONS } from "./hotspot_types";

type ToolItem = { tool: Tool; label: string; help: string; key: string; icon: LucideIcon; startsGroup?: boolean };

const TOOLS: ToolItem[] = [
  { tool: "select", label: "Select", help: "Select, move and resize hotspots", key: "V", icon: MousePointer2 },
  { tool: "product", label: "Product", help: "Shoppable product from your feed", key: "P", icon: HOTSPOT_ICONS.product, startsGroup: true },
  { tool: "link", label: "Link", help: "Web address, email or phone", key: "L", icon: HOTSPOT_ICONS.link },
  { tool: "page", label: "Page jump", help: "Go to another page", key: "J", icon: HOTSPOT_ICONS.page },
  { tool: "video", label: "Video", help: "YouTube, Vimeo or an upload", key: "M", icon: HOTSPOT_ICONS.video, startsGroup: true },
  { tool: "image", label: "Image", help: "Picture in a lightbox or on the page", key: "I", icon: HOTSPOT_ICONS.image },
  { tool: "slideshow", label: "Slideshow", help: "Several pictures that rotate", key: "S", icon: HOTSPOT_ICONS.slideshow },
  { tool: "external", label: "Web page", help: "Another site in a pop-up", key: "X", icon: HOTSPOT_ICONS.external, startsGroup: true },
  { tool: "custom", label: "Custom", help: "An event for your own code", key: "C", icon: HOTSPOT_ICONS.custom },
];

/** Floating palette left of the canvas. Hovering a tool shows its name, purpose and key. */
export function ToolRail() {
  const tool = useEditorStore((state) => state.tool);
  const setTool = useEditorStore((state) => state.setTool);

  return (
    <div className="relative z-3 py-3.5 pl-3.5 [@media(max-height:640px)]:pt-2.5">
      <nav aria-label="Hotspot tools" className="flex flex-col gap-0.5 rounded-lg border border-line bg-surface p-1.5 shadow-float">
        {TOOLS.map((item) => (
          <button
            key={item.tool}
            type="button"
            aria-pressed={tool === item.tool}
            aria-label={`${item.label} (${item.key})`}
            onClick={() => setTool(item.tool)}
            className={cn(
              "group relative grid size-11 cursor-pointer place-items-center rounded-[11px] border-0 bg-transparent text-muted hover:bg-surface-2 hover:text-ink [@media(max-height:640px)]:h-9 [@media(max-height:640px)]:w-[38px]",
              "aria-pressed:bg-accent aria-pressed:text-accent-ink",
              item.startsGroup && "mt-[7px] before:absolute before:inset-x-2.5 before:-top-[5px] before:h-px before:bg-line before:content-['']",
            )}
          >
            <item.icon size={19} strokeWidth={1.8} aria-hidden="true" />
            <span
              role="tooltip"
              className="pointer-events-none absolute top-1/2 left-[calc(100%+12px)] z-10 grid w-max max-w-[220px] -translate-x-1 -translate-y-1/2 grid-cols-[1fr_auto] gap-x-2.5 gap-y-0.5 rounded-[10px] bg-ink px-2.5 py-2 text-left text-white opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
            >
              <b className="text-[12.5px] font-semibold">{item.label}</b>
              <Kbd tone="dark" className="col-start-2 row-start-1">
                {item.key}
              </Kbd>
              <small className="col-span-full text-2xs text-white/70">{item.help}</small>
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
}
