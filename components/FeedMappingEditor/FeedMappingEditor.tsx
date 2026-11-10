"use client";

import { Select } from "@/components/Select/Select";
import type { FeedField, FeedFieldMapping } from "@/types/settings";
import styles from "./FeedMappingEditor.module.css";

const FIELD_INFO: Record<FeedField, { label: string; required?: boolean; hint?: string }> = {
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

/** Field order: required first. */
const ORDER: FeedField[] = ["sku", "title", "price", "url", "salePrice", "images", "availability", "description", "brand", "category", "gtin"];

/** Maps feed columns to product fields, showing a sample value from the feed for each choice. */
export function FeedMappingEditor({
  columns,
  sample,
  mapping,
  onChange,
  disabled,
}: {
  columns: string[];
  /** First feed row, to show example values. */
  sample?: Record<string, string>;
  mapping: FeedFieldMapping;
  onChange: (mapping: FeedFieldMapping) => void;
  disabled?: boolean;
}) {
  const options = [{ value: "", label: "Not used" }, ...columns.map((c) => ({ value: c, label: c }))];

  return (
    <div className={styles.table} role="table" aria-label="Column mapping">
      <div className={styles.head} role="row">
        <span role="columnheader">Product field</span>
        <span role="columnheader">Feed column</span>
        <span role="columnheader">Example from your feed</span>
      </div>
      {ORDER.map((field) => {
        const info = FIELD_INFO[field];
        const col = mapping[field] ?? "";
        const example = col && sample ? sample[col] : "";
        const missing = info.required && !col;
        return (
          <div key={field} className={`${styles.row} ${missing ? styles.missing : ""}`} role="row">
            <span role="cell" className={styles.field}>
              <b>
                {info.label}
                {info.required && <em title="Required"> *</em>}
              </b>
              {info.hint && <small>{info.hint}</small>}
            </span>
            <span role="cell">
              <Select
                size="sm"
                ariaLabel={`Feed column for ${info.label}`}
                value={col}
                options={options}
                disabled={disabled}
                onChange={(v) => {
                  const next = { ...mapping };
                  if (v) next[field] = v;
                  else delete next[field];
                  onChange(next);
                }}
              />
            </span>
            <span role="cell" className={styles.example} title={example}>
              {missing ? <span className={styles.need}>Choose a column</span> : example || <span className={styles.none}>—</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
