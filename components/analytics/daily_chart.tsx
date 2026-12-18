import { Box } from "@/ui";

type Day = { date: string; views: number; clicks: number };

const WIDTH = 760;
const HEIGHT = 220;
const PAD = { left: 36, right: 12, top: 16, bottom: 28 };

/** A round step for the y axis that gives about four grid lines: 1, 2, 5, 10, 20, 50 … */
function nice_step(max: number) {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / power;
  return Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * power);
}

/** Views per day as bars, hotspot clicks as a line, on one scale. */
export function DailyChart({ daily }: { daily: Day[] }) {
  const max = Math.max(1, ...daily.map((day) => Math.max(day.views, day.clicks)));
  const step = nice_step(max);
  const top = Math.ceil(max / step) * step;
  const inner_width = WIDTH - PAD.left - PAD.right;
  const inner_height = HEIGHT - PAD.top - PAD.bottom;
  const bar_width = inner_width / Math.max(1, daily.length);
  const y = (value: number) => PAD.top + inner_height - (value / top) * inner_height;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const label_every = Math.ceil(daily.length / 8);
  const clicks_line = daily.map((day, i) => `${i === 0 ? "M" : "L"}${PAD.left + bar_width * i + bar_width / 2},${y(day.clicks)}`).join(" ");
  const empty = daily.every((day) => day.views === 0 && day.clicks === 0);

  return (
    <Box as="figure" className="m-0 px-[18px] pb-2 pt-4">
      <div className="flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-3 rounded-[2px] bg-accent opacity-85" /> Views
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-0.5 w-3 bg-warn" /> Hotspot clicks
        </span>
      </div>

      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Views and hotspot clicks per day" className="block h-auto w-full">
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-line" />
            <text x={PAD.left - 6} y={y(tick) + 4} textAnchor="end" className="fill-faint text-[11px] tabular-nums">
              {tick.toLocaleString()}
            </text>
          </g>
        ))}

        {daily.map((day, i) => (
          <g key={day.date}>
            <rect
              x={PAD.left + bar_width * i + bar_width * 0.18}
              y={y(day.views)}
              width={bar_width * 0.64}
              height={Math.max(0, PAD.top + inner_height - y(day.views))}
              rx={2}
              className="fill-accent opacity-85 hover:opacity-100"
            >
              <title>{`${day.date}: ${day.views} views, ${day.clicks} clicks`}</title>
            </rect>
            {i % label_every === 0 && (
              <text x={PAD.left + bar_width * i + bar_width / 2} y={HEIGHT - 8} textAnchor="middle" className="fill-faint text-[11px] tabular-nums">
                {day.date.slice(5).replace("-", "/")}
              </text>
            )}
          </g>
        ))}

        {empty ? (
          <text x={WIDTH / 2} y={HEIGHT / 2} textAnchor="middle" className="fill-muted text-sm">
            No reader activity in this period yet
          </text>
        ) : (
          <path d={clicks_line} className="fill-none stroke-warn stroke-2 [stroke-linejoin:round]" />
        )}
      </svg>
    </Box>
  );
}
