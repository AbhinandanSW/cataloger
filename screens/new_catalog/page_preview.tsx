import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/common/cn";
import { FormError } from "@/components/form_error";
import type { CatalogPreview } from "@/types/api";
import { Box, Button } from "@/ui";

type PagePreviewProps = { preview?: CatalogPreview; busy: boolean; error: unknown; onPage: (page: number) => void };

/** The real rendered page beside the form, with page controls. */
export function PagePreview({ preview, busy, error, onPage }: PagePreviewProps) {
  const page = preview?.page ?? 0;
  const last = Math.max(0, (preview?.pageCount ?? 1) - 1);
  const label = preview?.pages[page]?.label;

  return (
    <aside aria-label="Preview" className="order-first flex flex-col gap-2.5 min-[1101px]:sticky min-[1101px]:top-4 min-[1101px]:order-none">
      <Box padding="none" className="overflow-hidden shadow-md">
        <div className="flex justify-between gap-2.5 border-b border-line px-3.5 py-3 text-sm">
          <b className="truncate">{label ?? "Preview"}</b>
          <span className="flex-none text-muted">{preview ? `Page ${page + 1} of ${preview.pageCount}` : ""}</span>
        </div>

        <div className={cn("grid min-h-[300px] place-items-center bg-[#ece8e1] p-5 transition-opacity min-[1101px]:min-h-[420px]", busy && "opacity-60")}>
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- rendered page image from our API
            <img src={preview.image} alt={`Page ${page + 1}: ${label ?? ""}`} className="block max-h-[46vh] max-w-full bg-white shadow-[0_1px_2px_rgba(16,48,42,0.08),0_14px_36px_rgba(16,48,42,0.18)] min-[1101px]:max-h-[62vh]" />
          ) : error ? (
            <FormError error={error} />
          ) : (
            <span className="aspect-[595/842] w-[70%] animate-shimmer rounded-[3px] bg-[#f3f0eb]" />
          )}
        </div>

        <div className="flex items-center gap-2.5 border-t border-line px-3 py-2.5">
          <Button size="sm" onClick={() => onPage(Math.max(0, page - 1))} disabled={!preview || page === 0} aria-label="Previous page">
            <ChevronLeft size={16} />
          </Button>
          <input type="range" min={0} max={last} value={page} onChange={(event) => onPage(Number(event.target.value))} aria-label="Page" className="flex-1 accent-accent" />
          <Button size="sm" onClick={() => onPage(Math.min(last, page + 1))} disabled={!preview || page >= last} aria-label="Next page">
            <ChevronRight size={16} />
          </Button>
        </div>
      </Box>
      <p className="text-[12.5px] text-muted">Products, prices and pictures come from your feed. Rebuild the catalog later to refresh them.</p>
    </aside>
  );
}
