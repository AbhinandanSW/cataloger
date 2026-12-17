import { Box } from "@/ui";

type RankListProps = { title: string; rows: { label: string; value: number }[]; empty: string };

/** A ranked list with bars: top pages, products, hotspots. */
export function RankList({ title, rows, empty }: RankListProps) {
  const max = Math.max(1, ...rows.map((row) => row.value));

  return (
    <Box as="section" className="flex flex-col gap-2.5 px-[18px] py-4">
      <h3 className="text-base">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {rows.map((row) => (
            <li key={row.label} className="grid grid-cols-[minmax(0,1.3fr)_1fr_44px] items-center gap-2.5 text-sm">
              <span className="truncate" title={row.label}>
                {row.label}
              </span>
              <span className="h-2 overflow-hidden rounded bg-surface-2">
                <i className="block h-full rounded bg-accent" style={{ width: `${(row.value / max) * 100}%` }} />
              </span>
              <b className="text-right tabular-nums">{row.value.toLocaleString()}</b>
            </li>
          ))}
        </ol>
      )}
    </Box>
  );
}
