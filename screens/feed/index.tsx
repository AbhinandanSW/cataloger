"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { EmptyState } from "@/components/empty_state";
import { FormError } from "@/components/form_error";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { ApiRequestError } from "@/common/api_client";
import { has_admin_rights, has_edit_rights } from "@/common/roles";
import { useFeed, useSyncFeed } from "@/hooks/queries/use_feeds";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { Button } from "@/ui";
import { ColumnMapping } from "./column_mapping";
import { DisconnectFeed } from "./disconnect_feed";
import { FeedSource } from "./feed_source";
import { FeedStats } from "./feed_stats";
import { SyncHistory } from "./sync_history";

/** One product feed: its health, column mapping, source and sync history. */
export function FeedScreen() {
  const { workspace: ws, feedId: feed_id } = useParams<{ workspace: string; feedId: string }>();
  const workspace = useWorkspace(ws);
  const feed = useFeed(feed_id);
  const sync = useSyncFeed(ws, feed_id);
  const role = workspace.data?.role;
  const is_admin = has_admin_rights(role);
  const feeds_link = `/w/${ws}/products/feeds`;

  if (feed.error instanceof ApiRequestError && feed.error.status === 404) {
    return (
      <StudioPage>
        <EmptyState title="Feed not found" action={<Link href={feeds_link}>Back to feeds</Link>}>
          It may have been disconnected.
        </EmptyState>
      </StudioPage>
    );
  }
  if (!feed.data) return null;

  const current = feed.data;

  return (
    <StudioPage className="max-w-[1100px] gap-[18px]">
      <title>{`${current.name} · Feeds`}</title>
      <PageHeader
        crumbs={
          <>
            <Link href={feeds_link}>Feeds</Link> /
          </>
        }
        title={current.name}
        description={current.isFile ? "Uploaded file" : current.sourceUrl}
        actions={
          has_edit_rights(role) && (
            <Button variant="primary" disabled={current.syncing || sync.isPending} onClick={() => sync.mutate()}>
              {current.syncing ? "Syncing…" : "↻ Sync now"}
            </Button>
          )
        }
      />
      <FormError error={sync.error} />

      <FeedStats feed={current} />
      <ColumnMapping ws={ws} feed={current} canEdit={is_admin} />
      {is_admin && <FeedSource ws={ws} feed={current} />}
      <SyncHistory feed={current} />
      {is_admin && <DisconnectFeed ws={ws} feed={current} />}
    </StudioPage>
  );
}
