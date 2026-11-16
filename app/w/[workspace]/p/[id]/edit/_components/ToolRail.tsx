"use client";

import { useEditorStore, type Tool } from "@/hooks/useEditorStore";
import styles from "../page.module.css";

/**
 * Left rail with the hotspot tools (select, link, page, product, image…).
 */

const TOOLS: {
  tool: Tool;
  label: string;
  key: string;
  disabled?: string;
  icon: string;
}[] = [
  { tool: "select", label: "Select", key: "V", icon: "M5 3l14 8-6 2-2 6z" },
  {
    tool: "product",
    label: "Product",
    key: "P",
    icon: "M6 6h15l-2 9H8zM9 20h.01M18 20h.01",
  },
  {
    tool: "link",
    label: "Link",
    key: "L",
    icon: "M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1",
  },
  {
    tool: "page",
    label: "Page jump",
    key: "J",
    icon: "M4 4h10v16H4zM14 12h7M18 9l3 3-3 3",
  },
  {
    tool: "video",
    label: "Video",
    key: "M",
    icon: "M3 5h18v14H3zM10 9l5 3-5 3z",
  },
  {
    tool: "external",
    label: "External",
    key: "X",
    icon: "M3 4h18v16H3zM3 9h18",
  },
  {
    tool: "custom",
    label: "Custom",
    key: "C",
    icon: "M8 7l-5 5 5 5M16 7l5 5-5 5",
  },
  {
    tool: "image",
    label: "Image",
    key: "I",
    icon: "M3 4h18v16H3zM21 16l-5-5-9 9",
  },
  {
    tool: "slideshow",
    label: "Slideshow",
    key: "S",
    icon: "M2 7h4v10H2zM8 5h8v14H8zM18 7h4v10h-4",
  },
];

export function ToolRail() {
  const tool = useEditorStore((s) => s.tool);
  const setTool = useEditorStore((s) => s.setTool);
  return (
    <nav className={styles.tools} aria-label="Hotspot tools">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          className={`${styles.tool} ${tool === t.tool ? styles.toolOn : ""}`}
          aria-pressed={tool === t.tool}
          disabled={!!t.disabled}
          title={
            t.disabled ??
            `${t.label}${t.key ? ` (${t.key})` : ""}${t.tool !== "select" ? " — then drag on the page" : ""}`
          }
          onClick={() => setTool(t.tool)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={t.icon} />
          </svg>
          <span>{t.label}</span>
          {t.key && <kbd>{t.key}</kbd>}
        </button>
      ))}
    </nav>
  );
}
