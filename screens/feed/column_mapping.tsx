"use client";

import { useState } from "react";
import { FeedMappingEditor } from "@/components/feed_mapping_editor";
import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { usePreviewFeed, useUpdateFeed } from "@/hooks/queries/use_feeds";
import type { FeedSummary } from "@/types/api";
import type { FeedFieldMapping } from "@/types/settings";
import { Button } from "@/ui";

/** Which feed column fills each product field. Admins can re-read the feed and change it. */
export function ColumnMapping({ ws, feed, canEdit }: { ws: string; feed: FeedSummary; canEdit: boolean }) {
  const preview = usePreviewFeed();
  const update = useUpdateFeed(ws, feed.id);
  const [mapping, set_mapping] = useState<FeedFieldMapping | null>(null);

  async function start_editing() {
    await preview.mutateAsync({ feedId: feed.id });
    set_mapping({ ...feed.fieldMapping });
  }

  async function save() {
    if (!mapping) return;
    await update.mutateAsync({ fieldMapping: mapping });
    set_mapping(null);
  }

  const edit_button = canEdit && !mapping && (
    <Button size="sm" disabled={preview.isPending} onClick={() => start_editing().catch(() => {})}>
      {preview.isPending ? "Reading feed…" : "Edit mapping"}
    </Button>
  );

  return (
    <SectionCard title="Column mapping" actions={edit_button}>
      <FormError error={preview.error ?? update.error} />
      {mapping && preview.data ? (
        <>
          <FeedMappingEditor columns={preview.data.columns} sample={preview.data.sample[0]} mapping={mapping} onChange={set_mapping} />
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="primary" disabled={update.isPending} onClick={() => save().catch(() => {})}>
              {update.isPending ? "Saving…" : "Save and re-sync"}
            </Button>
            <Button onClick={() => set_mapping(null)}>Cancel</Button>
          </div>
        </>
      ) : (
        <dl className="m-0 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
          {Object.entries(feed.fieldMapping).map(([field, column]) => (
            <div key={field} className="flex justify-between gap-2 rounded-md bg-surface-2 px-3 py-2">
              <dt className="font-semibold text-muted">{field}</dt>
              <dd className="m-0 truncate">
                <code>{column}</code>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </SectionCard>
  );
}
