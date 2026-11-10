import type { AnalyticsTotals } from "@/types/api";
import styles from "./AnalyticsPanels.module.css";

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");

/** Headline numbers. */
export function KpiTiles({ totals }: { totals: AnalyticsTotals }) {
  const tiles = [
    { label: "Views", value: totals.views, sub: `${totals.visitors.toLocaleString()} readers` },
    { label: "Page views", value: totals.pageViews, sub: totals.views ? `${(totals.pageViews / totals.views).toFixed(1)} per visit` : "—" },
    { label: "Hotspot clicks", value: totals.hotspotClicks, sub: `${pct(totals.hotspotClicks, totals.views)} of visits` },
    { label: "Product opens", value: totals.productClicks, sub: `${totals.shopClicks.toLocaleString()} went to the shop` },
  ];
  return (
    <div className={styles.tiles}>
      {tiles.map((t) => (
        <div key={t.label} className={styles.tile}>
          <small>{t.label}</small>
          <b>{t.value.toLocaleString()}</b>
          <span>{t.sub}</span>
        </div>
      ))}
    </div>
  );
}

/** Views per day as bars, hotspot clicks as a line, on one scale. */
export function DailyChart({ daily }: { daily: { date: string; views: number; clicks: number }[] }) {
  const W = 760;
  const H = 220;
  const pad = { l: 36, r: 12, t: 16, b: 28 };
  const max = Math.max(1, ...daily.map((d) => Math.max(d.views, d.clicks)));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const bw = iw / Math.max(1, daily.length);
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.ceil(daily.length / 8);
  const line = daily.map((d, i) => `${i === 0 ? "M" : "L"}${pad.l + bw * i + bw / 2},${y(d.clicks)}`).join(" ");
  const empty = daily.every((d) => d.views === 0 && d.clicks === 0);

  return (
    <figure className={styles.chart}>
      <div className={styles.legend}>
        <span className={styles.lgViews}>Views</span>
        <span className={styles.lgClicks}>Hotspot clicks</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Views and hotspot clicks per day">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className={styles.grid} />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className={styles.axis}>
              {t.toLocaleString()}
            </text>
          </g>
        ))}
        {daily.map((d, i) => (
          <g key={d.date}>
            <rect
              x={pad.l + bw * i + bw * 0.18}
              y={y(d.views)}
              width={bw * 0.64}
              height={Math.max(0, pad.t + ih - y(d.views))}
              rx={2}
              className={styles.bar}
            >
              <title>{`${d.date}: ${d.views} views, ${d.clicks} clicks`}</title>
            </rect>
            {i % labelEvery === 0 && (
              <text x={pad.l + bw * i + bw / 2} y={H - 8} textAnchor="middle" className={styles.axis}>
                {d.date.slice(5).replace("-", "/")}
              </text>
            )}
          </g>
        ))}
        {!empty && <path d={line} className={styles.line} />}
        {empty && (
          <text x={W / 2} y={H / 2} textAnchor="middle" className={styles.emptyText}>
            No reader activity in this period yet
          </text>
        )}
      </svg>
    </figure>
  );
}

function niceStep(max: number) {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / pow;
  return Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow);
}

/** Simple ranked list with bars (top pages, products, hotspots). */
export function RankList({ title, rows, empty }: { title: string; rows: { label: string; value: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className={styles.rank}>
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className={styles.muted}>{empty}</p>
      ) : (
        <ol>
          {rows.map((r) => (
            <li key={r.label}>
              <span className={styles.rankLabel} title={r.label}>
                {r.label}
              </span>
              <span className={styles.rankBar}>
                <i style={{ width: `${(r.value / max) * 100}%` }} />
              </span>
              <b>{r.value.toLocaleString()}</b>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
