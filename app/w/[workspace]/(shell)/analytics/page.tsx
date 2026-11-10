"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { DailyChart, KpiTiles } from "@/components/AnalyticsPanels/AnalyticsPanels";
import { FormError } from "@/components/FormError/FormError";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { Select } from "@/components/Select/Select";
import { StatusPill } from "@/components/StatusPill/StatusPill";
import { RANGE_OPTIONS, useWorkspaceAnalytics } from "@/hooks/useAnalyticsData";
import { useWorkspace } from "@/hooks/useWorkspace";
import styles from "./page.module.css";

export default function WorkspaceAnalyticsPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <WorkspaceAnalyticsView />
    </Suspense>
  );
}

function WorkspaceAnalyticsView() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const [days, setDays] = useState("30");
  const data = useWorkspaceAnalytics(ws, Number(days));
  const a = data.data;

  return (
    <div className={styles.page}>
      <title>{`Analytics · ${workspace.data?.workspace.name ?? "Flipbook Studio"}`}</title>
      <PageHeader
        crumbs={workspace.data?.workspace.name}
        title="Analytics"
        description="How readers use your flipbooks. Draft previews by your team are not counted."
        actions={<Select className={styles.range} ariaLabel="Date range" value={days} onChange={setDays} options={RANGE_OPTIONS} />}
      />
      <FormError error={data.error} />
      {a && (
        <>
          <KpiTiles totals={a.totals} />
          <DailyChart daily={a.daily} />
          <section className={styles.card}>
            <h2>By publication</h2>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Publication</th>
                    <th className={styles.num}>Views</th>
                    <th className={styles.num}>Readers</th>
                    <th className={styles.num}>Page views</th>
                    <th className={styles.num}>Hotspot clicks</th>
                    <th className={styles.num}>Product opens</th>
                    <th className={styles.num}>To shop</th>
                  </tr>
                </thead>
                <tbody>
                  {a.publications.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <span className={styles.pub}>
                          <Link href={`/w/${ws}/p/${p.id}/analytics`}>{p.name}</Link>
                          <StatusPill status={p.status} />
                        </span>
                      </td>
                      <td className={styles.num}>{p.views.toLocaleString()}</td>
                      <td className={styles.num}>{p.visitors.toLocaleString()}</td>
                      <td className={styles.num}>{p.pageViews.toLocaleString()}</td>
                      <td className={styles.num}>{p.hotspotClicks.toLocaleString()}</td>
                      <td className={styles.num}>{p.productClicks.toLocaleString()}</td>
                      <td className={styles.num}>{p.shopClicks.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {a.publications.length === 0 && <p className={styles.empty}>No publications yet.</p>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
