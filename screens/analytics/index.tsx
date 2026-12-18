"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { DailyChart } from "@/components/analytics/daily_chart";
import { KpiTiles } from "@/components/analytics/kpi_tiles";
import { FormError } from "@/components/form_error";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { RANGE_OPTIONS, useWorkspaceAnalytics } from "@/hooks/queries/use_analytics_data";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { Select } from "@/ui";
import { PublicationsTable } from "./publications_table";

/** Reader numbers for the whole workspace. */
export function AnalyticsScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const [days, set_days] = useState("30");
  const analytics = useWorkspaceAnalytics(ws, Number(days));
  const data = analytics.data;

  return (
    <StudioPage>
      <title>{`Analytics · ${workspace.data?.workspace.name ?? "WizCatalog"}`}</title>
      <PageHeader
        crumbs={workspace.data?.workspace.name}
        title="Analytics"
        description="How readers use your flipbooks. Draft previews by your team are not counted."
        actions={<Select className="w-[180px]" ariaLabel="Date range" value={days} onChange={set_days} options={RANGE_OPTIONS} />}
      />
      <FormError error={analytics.error} />
      {data && (
        <>
          <KpiTiles totals={data.totals} />
          <DailyChart daily={data.daily} />
          <PublicationsTable ws={ws} rows={data.publications} />
        </>
      )}
    </StudioPage>
  );
}
