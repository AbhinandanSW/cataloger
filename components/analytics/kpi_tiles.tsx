import type { AnalyticsTotals } from "@/types/api";
import { Stat } from "@/ui";

const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

/** The four headline numbers of a period. */
export function KpiTiles({ totals }: { totals: AnalyticsTotals }) {
  const tiles = [
    { label: "Views", value: totals.views, sub: `${totals.visitors.toLocaleString()} ${totals.visitors === 1 ? "reader" : "readers"}` },
    { label: "Page views", value: totals.pageViews, sub: totals.views ? `${(totals.pageViews / totals.views).toFixed(1)} per visit` : "—" },
    { label: "Hotspot clicks", value: totals.hotspotClicks, sub: `${share(totals.hotspotClicks, totals.views)} of visits` },
    { label: "Product opens", value: totals.productClicks, sub: `${totals.shopClicks.toLocaleString()} went to the shop` },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 min-[861px]:grid-cols-4">
      {tiles.map((tile) => (
        <Stat key={tile.label} label={tile.label} value={tile.value.toLocaleString()} sub={tile.sub} />
      ))}
    </div>
  );
}
