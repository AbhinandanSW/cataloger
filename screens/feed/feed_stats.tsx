import { feed_health, schedule_label } from "@/common/feeds";
import { time_ago } from "@/common/format";
import type { FeedSummary } from "@/types/api";
import { Stat } from "@/ui";

const TONE_CLASS = { ok: "text-ok", warn: "text-warn", bad: "text-bad", neutral: "text-muted" };

/** Health, product count, last sync and currency at a glance. */
export function FeedStats({ feed }: { feed: FeedSummary }) {
  const health = feed_health(feed);

  return (
    <div className="grid grid-cols-2 gap-3 min-[861px]:grid-cols-4">
      <Stat
        size="md"
        label="Status"
        value={<span className={TONE_CLASS[health.tone]}>{health.label}</span>}
        sub={feed.lastError && <span className="block truncate text-bad">{feed.lastError}</span>}
      />
      <Stat size="md" label="Products in feed" value={feed.activeCount.toLocaleString()} sub={`${(feed.productCount - feed.activeCount).toLocaleString()} removed`} />
      <Stat size="md" label="Last sync" value={feed.lastSyncedAt ? time_ago(new Date(feed.lastSyncedAt)) : "Never"} sub={schedule_label(feed)} />
      <Stat size="md" label="Currency" value={feed.currency} sub={`${feed.sourceType.toUpperCase()} feed`} />
    </div>
  );
}
