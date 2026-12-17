"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { DailyChart } from "@/components/analytics/daily_chart";
import { KpiTiles } from "@/components/analytics/kpi_tiles";
import { RankList } from "@/components/analytics/rank_list";
import { FormError } from "@/components/form_error";
import { PublicationHeader } from "@/components/publication_header";
import { StudioPage } from "@/components/studio_page";
import { RANGE_OPTIONS, usePublicationAnalytics } from "@/hooks/queries/use_analytics_data";
import { usePublication } from "@/hooks/queries/use_publications";
import { Select } from "@/ui";
import { ReportButton } from "./report_button";

const capitalise = (word: string) => word[0].toUpperCase() + word.slice(1);

/** Reader numbers for one publication, with an Excel report to download. */
export function PublicationAnalyticsScreen() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const publication = usePublication(id);
  const [days, set_days] = useState("30");
  const [report_error, set_report_error] = useState<unknown>(null);
  const analytics = usePublicationAnalytics(id, Number(days));
  const data = analytics.data;

  return (
    <StudioPage className="max-w-[1200px] gap-[18px]">
      <title>{`Analytics · ${publication.data?.name ?? "Publication"}`}</title>
      <PublicationHeader
        ws={ws}
        id={id}
        name={publication.data?.name ?? "…"}
        tab="analytics"
        actions={
          <div className="flex items-center gap-2.5">
            <Select className="w-[180px]" ariaLabel="Date range" value={days} onChange={set_days} options={RANGE_OPTIONS} />
            <ReportButton id={id} days={Number(days)} onError={set_report_error} />
          </div>
        }
      />
      <FormError error={analytics.error ?? report_error} />

      {data && (
        <>
          <KpiTiles totals={data.totals} />
          <DailyChart daily={data.daily} />
          <div className="grid gap-3 min-[961px]:grid-cols-3">
            <RankList title="Most viewed pages" rows={data.topPages.map((row) => ({ label: `Page ${row.page}`, value: row.views }))} empty="No page views yet." />
            <RankList
              title="Most opened products"
              rows={data.topProducts.map((row) => ({ label: row.title ? `${row.title} (${row.sku})` : row.sku, value: row.clicks }))}
              empty="No product opens yet."
            />
            <RankList title="Devices" rows={data.devices.map((row) => ({ label: capitalise(row.device), value: row.sessions }))} empty="No readers yet." />
          </div>
          <p className="text-[12.5px] text-muted">Counts include readers of the live and unlisted versions. Draft previews by your team are not counted.</p>
        </>
      )}
    </StudioPage>
  );
}
