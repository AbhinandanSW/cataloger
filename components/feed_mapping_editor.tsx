"use client";

import { cn } from "@/common/cn";
import type { FeedField, FeedFieldMapping } from "@/types/settings";
import { Select } from "@/ui";

const FIELDS: Record<FeedField, { label: string; required?: boolean; hint?: string }> = {
  sku: { label: "SKU / product ID", required: true, hint: "Hotspots link to products by this" },
  title: { label: "Title", required: true },
  price: { label: "Price", required: true, hint: "“89.95 EUR” and “1.299,00” both work" },
  url: { label: "Product page URL", required: true },
  salePrice: { label: "Sale price" },
  images: { label: "Image URLs", hint: "Several images may be separated by | or commas" },
  availability: { label: "Stock / availability" },
  description: { label: "Description" },
  brand: { label: "Brand" },
  category: { label: "Category" },
  gtin: { label: "GTIN / EAN" },
};

/** Required fields first. */
const FIELD_ORDER: FeedField[] = ["sku", "title", "price", "url", "salePrice", "images", "availability", "description", "brand", "category", "gtin"];

const ROW_CLASS = "grid grid-cols-1 items-center gap-1.5 px-3.5 py-2 min-[761px]:grid-cols-[minmax(180px,1.1fr)_minmax(160px,1fr)_minmax(0,1.2fr)] min-[761px]:gap-3";

type FeedMappingEditorProps = {
  columns: string[];
  /** The feed's first row, to show example values. */
  sample?: Record<string, string>;
  mapping: FeedFieldMapping;
  onChange: (mapping: FeedFieldMapping) => void;
  disabled?: boolean;
};

/** Maps feed columns to product fields, with an example value from the feed for each. */
export function FeedMappingEditor({ columns, sample, mapping, onChange, disabled }: FeedMappingEditorProps) {
  const options = [{ value: "", label: "Not used" }, ...columns.map((column) => ({ value: column, label: column }))];

  const set_column = (field: FeedField, column: string) => {
    const next = { ...mapping };
    if (column) next[field] = column;
    else delete next[field];
    onChange(next);
  };

  return (
    <div role="table" aria-label="Column mapping" className="overflow-hidden rounded-lg border border-line">
      <div role="row" className={cn(ROW_CLASS, "hidden bg-surface-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-faint min-[761px]:grid")}>
        <span role="columnheader">Product field</span>
        <span role="columnheader">Feed column</span>
        <span role="columnheader">Example from your feed</span>
      </div>

      {FIELD_ORDER.map((field) => {
        const info = FIELDS[field];
        const column = mapping[field] ?? "";
        const example = column && sample ? sample[column] : "";
        const missing = info.required && !column;

        return (
          <div key={field} role="row" className={cn(ROW_CLASS, "border-t border-line first:border-t-0 min-[761px]:first:border-t", missing && "bg-warn-soft")}>
            <span role="cell" className="flex flex-col">
              <b className="font-semibold">
                {info.label}
                {info.required && (
                  <em title="Required" className="not-italic text-bad">
                    {" "}
                    *
                  </em>
                )}
              </b>
              {info.hint && <small className="text-2xs text-muted">{info.hint}</small>}
            </span>
            <span role="cell">
              <Select
                size="sm"
                ariaLabel={`Feed column for ${info.label}`}
                value={column}
                options={options}
                disabled={disabled}
                onChange={(value) => set_column(field, value)}
              />
            </span>
            <span role="cell" title={example} className="truncate font-mono text-[12.5px]">
              {missing ? <span className="font-sans text-xs font-semibold text-warn">Choose a column</span> : example || <span className="text-faint">—</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
