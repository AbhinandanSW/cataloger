import type { ProcessingStatus, PublicationStatus } from "@/types/enums";
import { Chip, type ChipTone } from "@/ui";

type Status = PublicationStatus | ProcessingStatus;

const STATUSES: Record<Status, { label: string; tone: ChipTone }> = {
  draft: { label: "Draft", tone: "neutral" },
  unlisted: { label: "Unlisted", tone: "outline" },
  live: { label: "Live", tone: "ok" },
  archived: { label: "Archived", tone: "neutral" },
  queued: { label: "Queued", tone: "warn" },
  processing: { label: "Processing", tone: "warn" },
  ready: { label: "Ready", tone: "ok" },
  failed: { label: "Failed", tone: "bad" },
};

/** A publication's status, or its conversion status, as a coloured chip. */
export function StatusPill({ status }: { status: Status }) {
  const { label, tone } = STATUSES[status];
  return (
    <Chip tone={tone} dot className={status === "archived" ? "text-faint" : undefined}>
      {label}
    </Chip>
  );
}
