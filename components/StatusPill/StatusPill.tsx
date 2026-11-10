import type { ProcessingStatus, PublicationStatus } from "@/types/enums";
import styles from "./StatusPill.module.css";

const LABELS: Record<PublicationStatus | ProcessingStatus, string> = {
  draft: "Draft",
  unlisted: "Unlisted",
  live: "Live",
  archived: "Archived",
  queued: "Queued",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
};

export function StatusPill({ status }: { status: PublicationStatus | ProcessingStatus }) {
  return <span className={`${styles.pill} ${styles[status]}`}>{LABELS[status]}</span>;
}
