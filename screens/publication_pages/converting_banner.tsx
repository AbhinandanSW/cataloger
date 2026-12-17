import type { PublicationDetail } from "@/types/api";

/** Shown while added or replacing pages are being converted. */
export function ConvertingBanner({ publication }: { publication: PublicationDetail }) {
  return (
    <div role="status" className="relative flex flex-col gap-0.5 overflow-hidden rounded-lg border border-accent bg-accent-soft px-4 py-3 text-sm text-ink">
      <b>Converting PDF pages…</b>
      <span>{publication.processingProgress} pages done. You can leave this page; changes appear when it is finished.</span>
      <i className="absolute bottom-0 left-0 h-[3px] w-2/5 animate-indeterminate bg-accent" />
    </div>
  );
}
