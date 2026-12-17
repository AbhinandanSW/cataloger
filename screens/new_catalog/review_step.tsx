import { cn } from "@/common/cn";
import type { CatalogPreview } from "@/types/api";
import { Alert } from "@/ui";
import { StepCard } from "./step_card";

/** Step 4: totals, warnings and every page; a page opens in the preview. */
export function ReviewStep({ preview, onPage }: { preview?: CatalogPreview; onPage: (page: number) => void }) {
  const stats = preview && [
    ["Pages", preview.pageCount],
    ["Products", preview.counts.reduce((sum, count) => sum + count.products, 0)],
    ["Sections", preview.counts.filter((count) => count.products > 0).length],
  ];

  return (
    <StepCard title="Review" description="Click a page to preview it. After creating, you can edit hotspots, publish and share it like any flipbook.">
      {!preview || !stats ? (
        <p className="text-[13.5px] text-muted">Preparing the preview…</p>
      ) : (
        <>
          <dl className="m-0 grid grid-cols-3 gap-2.5">
            {stats.map(([label, value]) => (
              <div key={label} className="rounded-md bg-surface-2 px-3.5 py-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-0.5 text-[22px] font-bold">{value}</dd>
              </div>
            ))}
          </dl>

          {preview.warnings.map((warning) => (
            <Alert key={warning} tone="warn">
              {warning}
            </Alert>
          ))}

          <ol className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-1.5 p-0">
            {preview.pages.map((page, index) => (
              <li key={index}>
                <button
                  type="button"
                  aria-current={index === preview.page}
                  onClick={() => onPage(index)}
                  className={cn("flex w-full cursor-pointer items-center gap-2.5 rounded-md border px-2.5 py-2 text-left text-sm font-medium text-ink", index === preview.page ? "border-accent bg-accent-soft" : "border-line bg-surface")}
                >
                  <span className="min-w-[22px] tabular-nums text-muted">{index + 1}</span>
                  {page.label}
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </StepCard>
  );
}
