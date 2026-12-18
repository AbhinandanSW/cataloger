"use client";

import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { api_download } from "@/common/api_client";
import { last_days } from "@/hooks/queries/use_analytics_data";
import { Button } from "@/ui";

/** Downloads the Excel report for the chosen period. Errors go to onError. */
export function ReportButton({ id, days, onError }: { id: string; days: number; onError: (error: unknown) => void }) {
  const [busy, set_busy] = useState(false);

  async function download() {
    const { from, to } = last_days(days);
    set_busy(true);
    onError(null);
    try {
      await api_download(`/publications/${id}/report?from=${from}&to=${to}`, "report.xlsx");
    } catch (error) {
      onError(error);
    } finally {
      set_busy(false);
    }
  }

  return (
    <Button onClick={download} disabled={busy} title="Excel workbook: every page with its products and product data, hotspots, and readers per page, product and contents section">
      <FileSpreadsheet size={16} strokeWidth={1.9} aria-hidden="true" />
      {busy ? "Preparing…" : "Download report"}
    </Button>
  );
}
