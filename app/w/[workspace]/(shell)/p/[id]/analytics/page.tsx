"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/Button/Button";
import { DailyChart, KpiTiles, RankList } from "@/components/AnalyticsPanels/AnalyticsPanels";
import { FormError } from "@/components/FormError/FormError";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { Select } from "@/components/Select/Select";
import { lastDays, RANGE_OPTIONS, usePublicationAnalytics } from "@/hooks/useAnalyticsData";
import { usePublication } from "@/hooks/usePublications";
import { apiDownload } from "@/utils/apiClient";
import { publicationTabs } from "@/utils/publicationTabs";
import styles from "./page.module.css";

export default function PublicationAnalyticsPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <PublicationAnalyticsView />
    </Suspense>
  );
}

function PublicationAnalyticsView() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const pub = usePublication(id);
  const [days, setDays] = useState("30");
  const data = usePublicationAnalytics(id, Number(days));
  const base = `/w/${ws}/p/${id}`;
  const a = data.data;
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);

  const downloadReport = async () => {
    const { from, to } = lastDays(Number(days));
    setExporting(true);
    setExportError(null);
    try {
      await apiDownload(`/publications/${id}/report?from=${from}&to=${to}`, "report.xlsx");
    } catch (err) {
      setExportError(err);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className={styles.page}>
      <title>{`Analytics · ${pub.data?.name ?? "Publication"}`}</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}`}>Publications</Link> /
          </>
        }
        title={pub.data?.name ?? "…"}
        actions={
          <div className={styles.actions}>
            <Select className={styles.range} ariaLabel="Date range" value={days} onChange={setDays} options={RANGE_OPTIONS} />
            <Button
              onClick={downloadReport}
              disabled={exporting}
              title="Excel workbook: every page with its products and product data, hotspots, and readers per page, product and contents section"
            >
              <FileSpreadsheet size={16} strokeWidth={1.9} aria-hidden="true" />
              {exporting ? "Preparing…" : "Download report"}
            </Button>
          </div>
        }
        tabs={publicationTabs(base, "analytics")}
      />
      <FormError error={data.error ?? exportError} />
      {a && (
        <>
          <KpiTiles totals={a.totals} />
          <DailyChart daily={a.daily} />
          <div className={styles.grid3}>
            <RankList
              title="Most viewed pages"
              rows={a.topPages.map((p) => ({ label: `Page ${p.page}`, value: p.views }))}
              empty="No page views yet."
            />
            <RankList
              title="Most opened products"
              rows={a.topProducts.map((p) => ({ label: p.title ? `${p.title} (${p.sku})` : p.sku, value: p.clicks }))}
              empty="No product opens yet."
            />
            <RankList
              title="Devices"
              rows={a.devices.map((d) => ({ label: d.device[0].toUpperCase() + d.device.slice(1), value: d.sessions }))}
              empty="No readers yet."
            />
          </div>
          <p className={styles.note}>
            Counts include readers of the live and unlisted versions. Draft previews by your team are not counted.
          </p>
        </>
      )}
    </div>
  );
}
