import Link from "next/link";
import { feed_health, schedule_label } from "@/common/feeds";
import { time_ago } from "@/common/format";
import type { FeedSummary } from "@/types/api";
import { Chip } from "@/ui";

/** One connected feed: source, product count, schedule and health. Opens the feed. */
export function FeedRow({ href, feed, isDefault }: { href: string; feed: FeedSummary; isDefault: boolean }) {
  const health = feed_health(feed);

  return (
    <Link
      href={href}
      className="grid grid-cols-[44px_1fr] items-center gap-4 rounded-lg border border-line bg-surface px-4 py-3.5 text-ink no-underline shadow-sm transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-md min-[861px]:grid-cols-[48px_minmax(0,1.6fr)_110px_minmax(0,1fr)_140px]"
    >
      <span aria-hidden="true" className="grid size-11 place-items-center rounded-[10px] bg-accent-soft font-mono text-[11px] font-bold text-accent">
        {feed.sourceType.toUpperCase()}
      </span>

      <span className="flex min-w-0 flex-col">
        <b className="flex items-center gap-2 font-semibold">
          {feed.name}
          {isDefault && <Chip tone="accent">Default</Chip>}
        </b>
        <small className="truncate text-xs text-muted">{feed.isFile ? "Uploaded file" : feed.sourceUrl}</small>
      </span>

      <span className="col-start-2 flex min-w-0 flex-col min-[861px]:col-start-auto">
        <b className="font-semibold tabular-nums">{feed.activeCount.toLocaleString()}</b>
        <small className="text-xs text-muted">products</small>
      </span>

      <span className="col-start-2 flex min-w-0 flex-col min-[861px]:col-start-auto">
        <b className="font-semibold">{schedule_label(feed)}</b>
        <small className="truncate text-xs text-muted">{feed.lastSyncedAt ? `Last sync ${time_ago(new Date(feed.lastSyncedAt))}` : "Not synced yet"}</small>
      </span>

      <Chip tone={health.tone} className="col-start-2 justify-self-start min-[861px]:col-start-auto min-[861px]:justify-self-end">
        {health.label}
      </Chip>
    </Link>
  );
}
