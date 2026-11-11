"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FormError } from "@/components/FormError/FormError";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { PlanNotice } from "@/components/PlanNotice/PlanNotice";
import { useFeeds } from "@/hooks/useFeeds";
import { useWorkspace } from "@/hooks/useWorkspace";
import { feedHealth, scheduleLabel } from "@/utils/feeds";
import { timeAgo } from "@/utils/format";
import { hasAdminRights } from "@/utils/roles";
import styles from "./page.module.css";

export default function FeedsPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Feeds />
    </Suspense>
  );
}

function Feeds() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const feeds = useFeeds(ws);
  const base = `/w/${ws}`;
  const isAdmin = hasAdminRights(workspace.data?.role);
  const defaultFeedId = workspace.data?.workspace.settings.productFeedId;
  const connect = isAdmin ? (
    <Link className={styles.primaryLink} href={`${base}/products/feeds/new`}>
      + Connect feed
    </Link>
  ) : undefined;

  return (
    <div className={styles.page}>
      <title>{`Feeds · ${workspace.data?.workspace.name ?? "Flipbook Studio"}`}</title>
      <PageHeader
        crumbs={workspace.data?.workspace.name}
        title="Products"
        description="Feeds keep product prices, stock and photos up to date in every flipbook."
        actions={connect}
        tabs={[
          { href: `${base}/products`, label: "Products", active: false },
          { href: `${base}/products/feeds`, label: "Feeds", active: true },
        ]}
      />
      <PlanNotice ws={ws} feature="products" />

      <FormError error={feeds.error} />

      {feeds.data?.length === 0 ? (
        <EmptyState title="No feeds connected" action={connect}>
          Paste the URL of a TSV, CSV or XML feed (Google Shopping works), or upload a file. We map its columns and keep
          it in sync.
        </EmptyState>
      ) : (
        <div className={styles.list}>
          {feeds.data?.map((f) => {
            const health = feedHealth(f);
            return (
              <Link key={f.id} href={`${base}/products/feeds/${f.id}`} className={styles.feed}>
                <span className={styles.icon} aria-hidden="true">
                  {f.sourceType.toUpperCase()}
                </span>
                <span className={styles.main}>
                  <b>
                    {f.name}
                    {f.id === defaultFeedId && <em className={styles.default}>Default</em>}
                  </b>
                  <small>{f.isFile ? "Uploaded file" : f.sourceUrl}</small>
                </span>
                <span className={styles.stat}>
                  <b>{f.activeCount.toLocaleString()}</b>
                  <small>products</small>
                </span>
                <span className={styles.stat}>
                  <b>{scheduleLabel(f)}</b>
                  <small>{f.lastSyncedAt ? `Last sync ${timeAgo(new Date(f.lastSyncedAt))}` : "Not synced yet"}</small>
                </span>
                <span className={`${styles.pill} ${styles[health.tone]}`}>{health.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
