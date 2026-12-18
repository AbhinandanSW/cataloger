import { StatusPill } from "@/components/status_pill";
import { time_ago } from "@/common/format";
import type { PublicationDetail } from "@/types/api";
import { Box } from "@/ui";

/** The cover and the publication's key facts, kept in view while the page scrolls. */
export function CoverCard({ publication }: { publication: PublicationDetail }) {
  const facts = [
    ["Status", <StatusPill key="status" status={publication.processingStatus === "ready" ? publication.status : publication.processingStatus} />],
    ["Pages", `${publication.pageCount} · ${publication.layout === "booklet" ? "Booklet" : "Single page"}`],
    ["Published", publication.publishedVersion ? `v${publication.publishedVersion} · ${time_ago(new Date(publication.publishedAt!))}` : "Not yet"],
    ["Edited", time_ago(new Date(publication.updatedAt))],
    ["Address", <code key="address">{publication.viewerUrl}</code>],
  ];

  return (
    <Box as="aside" padding="none" className="overflow-hidden min-[901px]:sticky min-[901px]:top-4">
      <div className="grid h-[300px] place-items-center border-b border-line bg-surface-2">
        {publication.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- cover image from our API
          <img src={publication.coverUrl} alt="" className="max-h-[256px] max-w-[78%] object-contain bg-white shadow-[0_1px_2px_rgba(0,0,0,0.12),0_8px_20px_rgba(0,0,0,0.14)]" />
        ) : (
          <span className="font-bold text-faint">PDF</span>
        )}
      </div>

      <dl className="m-0 flex flex-col gap-2.5 px-4 py-3.5 text-sm">
        {facts.map(([label, value]) => (
          <div key={label as string} className="flex items-center justify-between gap-2.5">
            <dt className="text-muted">{label}</dt>
            <dd className="m-0 truncate text-right">{value}</dd>
          </div>
        ))}
      </dl>

      {publication.hasUnpublishedChanges && <p className="mx-4 mb-4 rounded-md bg-warn-soft px-2.5 py-2 text-[12.5px] font-semibold text-warn">Edits are waiting to be published.</p>}
    </Box>
  );
}
