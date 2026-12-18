"use client";

import { useRef, useState } from "react";
import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { SCHEDULE_OPTIONS } from "@/common/feeds";
import { upload_file } from "@/common/upload";
import { useUpdateFeed } from "@/hooks/queries/use_feeds";
import type { FeedSummary } from "@/types/api";
import { Button, Select, TextField } from "@/ui";

/** Where the feed comes from: a new file for uploaded feeds, or the URL and refresh schedule. */
export function FeedSource({ ws, feed }: { ws: string; feed: FeedSummary }) {
  const update = useUpdateFeed(ws, feed.id);
  const file_input = useRef<HTMLInputElement>(null);
  const [url, set_url] = useState(feed.sourceUrl ?? "");
  const [schedule, set_schedule] = useState(String(feed.syncIntervalMinutes));
  const [uploading, set_uploading] = useState(false);
  const [upload_error, set_upload_error] = useState<Error | null>(null);
  const unchanged = url === feed.sourceUrl && schedule === String(feed.syncIntervalMinutes);

  async function upload(file: File) {
    set_uploading(true);
    set_upload_error(null);
    try {
      await update.mutateAsync({ uploadKey: await upload_file(file, "text/feed") });
    } catch (error) {
      set_upload_error(error as Error);
    } finally {
      set_uploading(false);
    }
  }

  return (
    <SectionCard title="Source">
      {feed.isFile ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <Button disabled={uploading} onClick={() => file_input.current?.click()}>
            {uploading ? "Uploading…" : "Upload a new file"}
          </Button>
          <span className="text-sm text-muted">Products are updated from the new file right away.</span>
          <input
            ref={file_input}
            type="file"
            hidden
            accept=".csv,.tsv,.txt,.xml"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload(file);
              event.target.value = "";
            }}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2.5">
          <TextField className="min-w-[260px] flex-1" label="Feed URL" value={url} onChange={(event) => set_url(event.target.value)} />
          <Select className="w-[190px]" label="Refresh" value={schedule} onChange={set_schedule} options={SCHEDULE_OPTIONS} />
          <Button
            disabled={update.isPending || unchanged}
            onClick={() => update.mutate({ ...(url !== feed.sourceUrl ? { sourceUrl: url.trim() } : {}), syncIntervalMinutes: Number(schedule) })}
          >
            Save
          </Button>
        </div>
      )}
      <FormError error={upload_error ?? update.error} />
    </SectionCard>
  );
}
