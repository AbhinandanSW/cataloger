"use client";

import type { DetectOptions } from "@/types/api";
import { SwitchField } from "@/ui";

const OPTIONS: { key: keyof DetectOptions; title: string; hint: string }[] = [
  {
    key: "annotations",
    title: "Hotspot annotations",
    hint: 'Comments in the PDF with hotspot JSON, e.g. {"type":"product","sku":"KT-2041"}, become hotspots exactly where they are.',
  },
  { key: "links", title: "Links in the PDF", hint: "Clickable links and page jumps already in the file." },
  { key: "urls", title: "Printed web addresses", hint: "Text like www.shop.com or hello@shop.com becomes a link." },
  { key: "products", title: "Products from your feeds", hint: "SKUs, EANs, product URLs and product names become product hotspots." },
];

export const DEFAULT_DETECT: DetectOptions = { annotations: true, links: true, urls: true, products: true };

type DetectOptionsFieldsProps = {
  value: DetectOptions;
  onChange: (next: DetectOptions) => void;
  disabled?: boolean;
};

/** The auto-hotspot switches, used by the upload dialog, the Pages tab and the editor. */
export function DetectOptionsFields({ value, onChange, disabled }: DetectOptionsFieldsProps) {
  return (
    <ul className="m-0 list-none divide-y divide-line rounded-md border border-line p-0">
      {OPTIONS.map((option) => (
        <li key={option.key} className="px-3 py-2.5">
          <SwitchField
            label={option.title}
            description={option.hint}
            checked={value[option.key]}
            disabled={disabled}
            onChange={(on) => onChange({ ...value, [option.key]: on })}
          />
        </li>
      ))}
    </ul>
  );
}
