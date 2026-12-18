import type { FeedSummary } from "@/types/api";

/** Health of a feed for list pills: syncing / failing / healthy / waiting. */
export function feed_health(f: FeedSummary): { label: string; tone: "warn" | "bad" | "ok" | "neutral" } {
  if (f.syncing) return { label: "Syncing…", tone: "warn" };
  if (f.lastRun?.status === "failed" || (!f.lastRun && f.lastError)) return { label: "Failing", tone: "bad" };
  if (f.lastRun?.status === "ok") return { label: f.lastRun.errors.length ? `${f.lastRun.errors.length} row warnings` : "Healthy", tone: f.lastRun.errors.length ? "warn" : "ok" };
  return { label: "Waiting", tone: "neutral" };
}

/** "Every hour", "Every 6 h", "Daily", or "When you upload a new file". */
export function schedule_label(f: Pick<FeedSummary, "isFile" | "syncIntervalMinutes">): string {
  if (f.isFile) return "When you upload a new file";
  const m = f.syncIntervalMinutes;
  if (m < 60) return `Every ${m} min`;
  if (m === 60) return "Every hour";
  if (m === 1440) return "Daily";
  if (m % 1440 === 0) return `Every ${m / 1440} days`;
  return `Every ${Math.round(m / 60)} h`;
}

export const SCHEDULE_OPTIONS = [
  { value: "15", label: "Every 15 minutes" },
  { value: "60", label: "Every hour" },
  { value: "360", label: "Every 6 hours" },
  { value: "1440", label: "Daily" },
];
