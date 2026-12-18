"use client";

import { ArrowDown, ArrowUp, Grid3x3, LayoutGrid, LayoutList, PanelTop, Trash2, type LucideIcon } from "lucide-react";
import { cn } from "@/common/cn";
import type { ProductFacets } from "@/types/api";
import { CATALOG_LAYOUT_LABELS, CATALOG_LAYOUTS, type CatalogLayout } from "@/types/catalog";
import { Chip, IconButton, Select, TextAreaField, TextField } from "@/ui";
import { last_category_part, type ProductSource, type SectionDraft } from "./draft";

const LAYOUT_ICONS: Record<CatalogLayout, LucideIcon> = { grid4: LayoutGrid, grid9: Grid3x3, hero: PanelTop, list: LayoutList };

const SOURCE_OPTIONS: { value: ProductSource; label: string }[] = [
  { value: "all", label: "All products" },
  { value: "category", label: "From a category" },
  { value: "brand", label: "From a brand" },
  { value: "search", label: "Matching words" },
  { value: "skus", label: "Pick by SKU" },
];

type SectionEditorProps = {
  section: SectionDraft;
  index: number;
  total: number;
  /** Products the preview found for this section, once it has run. */
  count?: number;
  facets?: ProductFacets;
  onChange: (fields: Partial<SectionDraft>) => void;
  onMove: (direction: 1 | -1) => void;
  onRemove: () => void;
};

/** One chapter of the catalog: its title, where its products come from, and its layout. */
export function SectionEditor({ section, index, total, count, facets, onChange, onMove, onRemove }: SectionEditorProps) {
  const choices = section.source === "category" ? facets?.categories : facets?.brands;
  const has_default_title = section.title.startsWith("Section ") || section.title === "All products";
  const picks_value = section.source === "category" || section.source === "brand";
  const value_label = section.source === "category" ? "Category" : "Brand";

  return (
    <li className="flex flex-col gap-3 rounded-md border border-line bg-paper px-4 pb-4 pt-3.5">
      <div className="flex items-center gap-2.5">
        <span className="text-sm font-bold text-accent">{String(index + 1).padStart(2, "0")}</span>
        <input
          value={section.title}
          maxLength={80}
          aria-label={`Section ${index + 1} title`}
          onChange={(event) => onChange({ title: event.target.value })}
          className="h-[34px] min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2.5 text-[15px] font-semibold text-ink hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
        />
        {count !== undefined && (
          <Chip tone={count ? "accent" : "bad"}>
            {count} product{count === 1 ? "" : "s"}
          </Chip>
        )}
        <span className="flex gap-0.5">
          <IconButton label="Move up" onClick={() => onMove(-1)} disabled={index === 0}>
            <ArrowUp size={15} />
          </IconButton>
          <IconButton label="Move down" onClick={() => onMove(1)} disabled={index === total - 1}>
            <ArrowDown size={15} />
          </IconButton>
          <IconButton label="Remove section" onClick={onRemove} disabled={total === 1}>
            <Trash2 size={15} />
          </IconButton>
        </span>
      </div>

      <div className="grid items-end gap-3 sm:grid-cols-[200px_minmax(0,1fr)_100px]">
        <Select label="Products" value={section.source} onChange={(source) => onChange({ source, value: "" })} options={SOURCE_OPTIONS} />

        {picks_value &&
          (choices?.length ? (
            <Select
              label={value_label}
              value={section.value}
              placeholder="Choose…"
              onChange={(value) => onChange({ value, ...(has_default_title && { title: last_category_part(value) }) })}
              options={choices.map((choice) => ({ value: choice.name, label: `${choice.name} (${choice.count})` }))}
            />
          ) : (
            <TextField label={value_label} value={section.value} onChange={(event) => onChange({ value: event.target.value })} />
          ))}
        {section.source === "search" && <TextField label="Words in the name or SKU" value={section.value} placeholder="mug" onChange={(event) => onChange({ value: event.target.value })} />}
        {section.source !== "skus" && (
          <TextField
            label="At most"
            type="number"
            min={1}
            max={300}
            value={section.limit}
            className="sm:col-start-3"
            onChange={(event) => onChange({ limit: Math.max(1, Math.min(300, Number(event.target.value) || 1)) })}
          />
        )}
      </div>

      {section.source === "skus" && (
        <TextAreaField label="SKUs, in the order you want them" rows={3} value={section.skus} placeholder="KT-2041, MG-1100, LP-0912" onChange={(event) => onChange({ skus: event.target.value })} />
      )}

      <div role="radiogroup" aria-label="Layout" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {CATALOG_LAYOUTS.map((layout) => {
          const Icon = LAYOUT_ICONS[layout];
          const chosen = section.layout === layout;
          return (
            <button
              key={layout}
              type="button"
              role="radio"
              aria-checked={chosen}
              title={CATALOG_LAYOUT_LABELS[layout].help}
              onClick={() => onChange({ layout })}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-1.5 rounded-md border px-1.5 py-2.5 text-[12.5px]",
                chosen ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line bg-surface font-medium text-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
              {CATALOG_LAYOUT_LABELS[layout].label}
            </button>
          );
        })}
      </div>

      <TextAreaField label="Intro (optional, on the divider page)" rows={2} maxLength={600} value={section.intro} onChange={(event) => onChange({ intro: event.target.value })} />
    </li>
  );
}
