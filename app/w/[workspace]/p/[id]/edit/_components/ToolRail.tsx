"use client";

import {
  AppWindow,
  Code,
  FileSymlink,
  Image as ImageIcon,
  Images,
  Link2,
  MousePointer2,
  ShoppingBag,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useEditorStore, type Tool } from "@/hooks/useEditorStore";
import styles from "../page.module.css";

/**
 * Floating tool palette on the left of the canvas: select, then one tool per hotspot type.
 * Hovering shows the name, what it does and its shortcut key.
 */

const TOOLS: { tool: Tool; label: string; help: string; key: string; icon: LucideIcon; group?: boolean }[] = [
  { tool: "select", label: "Select", help: "Select, move and resize hotspots", key: "V", icon: MousePointer2 },
  { tool: "product", label: "Product", help: "Shoppable product from your feed", key: "P", icon: ShoppingBag, group: true },
  { tool: "link", label: "Link", help: "Web address, email or phone", key: "L", icon: Link2 },
  { tool: "page", label: "Page jump", help: "Go to another page", key: "J", icon: FileSymlink },
  { tool: "video", label: "Video", help: "YouTube, Vimeo or an upload", key: "M", icon: Video, group: true },
  { tool: "image", label: "Image", help: "Picture in a lightbox or on the page", key: "I", icon: ImageIcon },
  { tool: "slideshow", label: "Slideshow", help: "Several pictures that rotate", key: "S", icon: Images },
  { tool: "external", label: "Web page", help: "Another site in a pop-up", key: "X", icon: AppWindow, group: true },
  { tool: "custom", label: "Custom", help: "An event for your own code", key: "C", icon: Code },
];

export function ToolRail() {
  const tool = useEditorStore((s) => s.tool);
  const setTool = useEditorStore((s) => s.setTool);
  return (
    <div className={styles.toolsCol}>
      <nav className={styles.tools} aria-label="Hotspot tools">
        {TOOLS.map((t) => (
          <button
            key={t.tool}
            type="button"
            className={`${styles.tool} ${tool === t.tool ? styles.toolOn : ""} ${t.group ? styles.toolGroup : ""}`}
            aria-pressed={tool === t.tool}
            aria-label={`${t.label} (${t.key})`}
            onClick={() => setTool(t.tool)}
          >
            <t.icon size={19} strokeWidth={1.8} aria-hidden="true" />
            <span className={styles.tip} role="tooltip">
              <b>{t.label}</b>
              <small>{t.help}</small>
              <kbd>{t.key}</kbd>
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
}
