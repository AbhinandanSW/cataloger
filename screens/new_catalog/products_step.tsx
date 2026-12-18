"use client";

import { Plus, Sparkles } from "lucide-react";
import type { ProductFacets } from "@/types/api";
import { Button, TextField } from "@/ui";
import { MAX_SECTIONS, last_category_part, new_section, type Draft, type SectionDraft } from "./draft";
import { SectionEditor } from "./section_editor";
import { StepCard } from "./step_card";

type ProductsStepProps = {
  draft: Draft;
  facets?: ProductFacets;
  /** Products per section from the latest preview. */
  countOf: (section_id: string) => number | undefined;
  onTitle: (title: string) => void;
  onSections: (sections: SectionDraft[]) => void;
};

/** Step 1: the title and the sections, each a chapter of products. */
export function ProductsStep({ draft, facets, countOf, onTitle, onSections }: ProductsStepProps) {
  const { sections } = draft;
  const categories = facets?.categories ?? [];

  const update = (id: string, fields: Partial<SectionDraft>) => onSections(sections.map((section) => (section.id === id ? { ...section, ...fields } : section)));

  const move = (index: number, direction: 1 | -1) => {
    const next = [...sections];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    onSections(next);
  };

  /** Replaces the sections with one per category, up to eight. */
  const one_per_category = () => {
    const picked = categories.slice(0, 8);
    if (picked.length) onSections(picked.map((category) => new_section({ title: last_category_part(category.name), source: "category", value: category.name })));
  };

  return (
    <StepCard title="What goes in" description="Give the catalog a title, then add sections. Each section becomes a chapter in the contents.">
      <TextField label="Catalog title" value={draft.title} maxLength={120} placeholder="Spring collection 2027" onChange={(event) => onTitle(event.target.value)} />

      <div className="mt-1.5 flex items-center justify-between">
        <h3 className="text-sm">Sections</h3>
        {categories.length > 1 && (
          <Button size="sm" variant="ghost" onClick={one_per_category} title="Replace the sections with one per product category">
            <Sparkles size={14} aria-hidden="true" /> One per category
          </Button>
        )}
      </div>

      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {sections.map((section, index) => (
          <SectionEditor
            key={section.id}
            section={section}
            index={index}
            total={sections.length}
            count={countOf(section.id)}
            facets={facets}
            onChange={(fields) => update(section.id, fields)}
            onMove={(direction) => move(index, direction)}
            onRemove={() => onSections(sections.filter((item) => item.id !== section.id))}
          />
        ))}
      </ol>

      <Button className="self-start" onClick={() => onSections([...sections, new_section({ title: `Section ${sections.length + 1}` })])} disabled={sections.length >= MAX_SECTIONS}>
        <Plus size={15} aria-hidden="true" /> Add section
      </Button>
    </StepCard>
  );
}
