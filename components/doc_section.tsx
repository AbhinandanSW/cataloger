import type { ReactNode } from "react";
import { Box, Prose } from "@/ui";

/** A titled card of docs text that the page's table of contents links to. */
export function DocSection({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <Box as="section" id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-4 flex-col gap-3.5 px-6 py-[22px]">
      <h2 id={`${id}-title`} className="text-[17px]">
        {title}
      </h2>
      <Prose>{children}</Prose>
    </Box>
  );
}

/** Links to the page's sections, as a row of pills. */
export function DocContents({ sections }: { sections: { id: string; label: string }[] }) {
  return (
    <nav aria-label="On this page" className="flex flex-wrap gap-1.5">
      {sections.map((section) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          className="rounded-full border border-line bg-surface px-[11px] py-[5px] text-sm font-semibold text-ink no-underline hover:border-accent hover:text-accent"
        >
          {section.label}
        </a>
      ))}
    </nav>
  );
}
