"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { EmptyState } from "@/components/empty_state";
import { FormError } from "@/components/form_error";
import { ProductsHeader } from "@/components/products_header";
import { StudioPage } from "@/components/studio_page";
import { has_admin_rights } from "@/common/roles";
import { useFeeds } from "@/hooks/queries/use_feeds";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { button_class } from "@/ui";
import { FeedRow } from "./feed_row";

/** The product feeds connected to the workspace. */
export function FeedsScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const feeds = useFeeds(ws);
  const base = `/w/${ws}/products/feeds`;
  const default_feed_id = workspace.data?.workspace.settings.productFeedId;

  const connect = has_admin_rights(workspace.data?.role) && (
    <Link href={`${base}/new`} className={button_class({ variant: "primary" })}>
      + Connect feed
    </Link>
  );

  return (
    <StudioPage>
      <title>{`Feeds · ${workspace.data?.workspace.name ?? "WizCatalog"}`}</title>
      <ProductsHeader ws={ws} workspaceName={workspace.data?.workspace.name} tab="feeds" description="Feeds keep product prices, stock and photos up to date in every flipbook." actions={connect} />
      <FormError error={feeds.error} />

      {feeds.data?.length === 0 ? (
        <EmptyState title="No feeds connected" action={connect}>
          Paste the URL of a TSV, CSV or XML feed (Google Shopping works), or upload a file. We map its columns and keep it in sync.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-2.5">
          {feeds.data?.map((feed) => (
            <FeedRow key={feed.id} href={`${base}/${feed.id}`} feed={feed} isDefault={feed.id === default_feed_id} />
          ))}
        </div>
      )}
    </StudioPage>
  );
}
