"use client";

import { Switch } from "@/components/Switch/Switch";
import type { DetectOptions } from "@/types/api";
import styles from "./DetectOptionsFields.module.css";

const ROWS: { key: keyof DetectOptions; title: string; hint: string }[] = [
  { key: "links", title: "Links in the PDF", hint: "Clickable links and page jumps already in the file." },
  { key: "urls", title: "Printed web addresses", hint: "Text like www.shop.com or hello@shop.com becomes a link." },
  { key: "products", title: "Products from your feeds", hint: "SKUs, EANs, product URLs and product names become product hotspots." },
];

export const DEFAULT_DETECT: DetectOptions = { links: true, urls: true, products: true };

/** The three auto-hotspot switches (upload dialog and editor). */
export function DetectOptionsFields({
  value,
  onChange,
  disabled,
}: {
  value: DetectOptions;
  onChange: (next: DetectOptions) => void;
  disabled?: boolean;
}) {
  return (
    <ul className={styles.list}>
      {ROWS.map((r) => (
        <li key={r.key}>
          <span>
            <b>{r.title}</b>
            <small>{r.hint}</small>
          </span>
          <Switch label={r.title} checked={value[r.key]} disabled={disabled} onChange={(on) => onChange({ ...value, [r.key]: on })} />
        </li>
      ))}
    </ul>
  );
}
