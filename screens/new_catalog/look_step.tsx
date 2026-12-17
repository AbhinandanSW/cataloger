"use client";

import { cn } from "@/common/cn";
import { PAGE_SIZE_POINTS, type CatalogPageSize } from "@/types/catalog";
import type { PublicationLayout } from "@/types/enums";
import { Select, SwitchField } from "@/ui";
import type { Draft } from "./draft";
import { StepCard } from "./step_card";

const SWATCHES = ["#1d4d43", "#0f766e", "#1d4ed8", "#7c3aed", "#be123c", "#c2410c", "#811459", "#111827"];

const PRODUCT_FIELDS = [
  ["price", "Price", "Sale prices show with the old price struck through"],
  ["brand", "Brand", ""],
  ["sku", "SKU", ""],
  ["description", "Description", "A few lines, on larger layouts"],
] as const;

const LAYOUT_OPTIONS: { value: PublicationLayout; label: string; description: string }[] = [
  { value: "booklet", label: "Booklet", description: "Two pages side by side, like a printed catalog" },
  { value: "single", label: "Single pages", description: "One page at a time" },
];

const GROUP_CLASS = "m-0 flex flex-col gap-2 border-0 p-0 [&>legend]:mb-1.5 [&>legend]:text-sm [&>legend]:font-semibold";
const TOGGLE_CLASS = "border-b border-line py-2.5 last:border-b-0";

type LookStepProps = { draft: Draft; onChange: (fields: Partial<Draft>) => void };

/** Step 2: page size, colour, what each product shows, and which extra pages there are. */
export function LookStep({ draft, onChange }: LookStepProps) {
  return (
    <StepCard title="Look" description="Page size, colour and what each product shows.">
      <fieldset className={GROUP_CLASS}>
        <legend>Page size</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(PAGE_SIZE_POINTS) as CatalogPageSize[]).map((size) => (
            <button
              key={size}
              type="button"
              aria-pressed={draft.pageSize === size}
              onClick={() => onChange({ pageSize: size })}
              className="flex h-[46px] cursor-pointer items-center gap-2.5 rounded-md border border-line bg-surface px-3.5 text-[13.5px] font-medium text-ink aria-pressed:border-accent aria-pressed:bg-accent-soft"
            >
              <span className="h-[26px] rounded-[3px] border-[1.5px] border-current opacity-60" style={{ aspectRatio: `${PAGE_SIZE_POINTS[size].w} / ${PAGE_SIZE_POINTS[size].h}` }} />
              {PAGE_SIZE_POINTS[size].label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className={GROUP_CLASS}>
        <legend>Colour</legend>
        <div className="flex flex-wrap items-center gap-2">
          {SWATCHES.map((colour) => (
            <button
              key={colour}
              type="button"
              aria-label={`Colour ${colour}`}
              aria-pressed={draft.accentColor.toLowerCase() === colour}
              onClick={() => onChange({ accentColor: colour })}
              style={{ background: colour }}
              className={cn("size-[30px] cursor-pointer rounded-full border-0 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]", "aria-pressed:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-ink)]")}
            />
          ))}
          <input
            value={draft.accentColor}
            maxLength={7}
            aria-label="Colour code"
            onChange={(event) => onChange({ accentColor: event.target.value.startsWith("#") ? event.target.value : `#${event.target.value}` })}
            className="ml-1.5 h-8 w-24 rounded-md border border-line bg-field px-2.5 font-mono text-sm font-medium text-ink"
          />
        </div>
      </fieldset>

      <fieldset className={GROUP_CLASS}>
        <legend>On each product</legend>
        {PRODUCT_FIELDS.map(([key, label, help]) => (
          <SwitchField key={key} className={TOGGLE_CLASS} label={label} description={help} checked={draft.show[key]} onChange={(on) => onChange({ show: { ...draft.show, [key]: on } })} />
        ))}
      </fieldset>

      <fieldset className={GROUP_CLASS}>
        <legend>Pages</legend>
        <SwitchField
          className={TOGGLE_CLASS}
          label="Contents page"
          description="After the cover, with links to each section (two or more sections)"
          checked={draft.contentsPage}
          onChange={(on) => onChange({ contentsPage: on })}
        />
        <SwitchField className={TOGGLE_CLASS} label="Section dividers" description="A full colour page with the section's title and intro" checked={draft.dividers} onChange={(on) => onChange({ dividers: on })} />
        <SwitchField className={TOGGLE_CLASS} label="Add to cart on products" description="Readers can add a product without opening it" checked={draft.quickAdd} onChange={(on) => onChange({ quickAdd: on })} />
      </fieldset>

      <Select label="Reader layout" value={draft.layout} onChange={(layout) => onChange({ layout })} options={LAYOUT_OPTIONS} />
    </StepCard>
  );
}
