/** The first rows of the feed as read, so the user can check the mapping against real values. */
export function SampleRows({ columns, rows }: { columns: string[]; rows: Record<string, string>[] }) {
  const shown = columns.slice(0, 8);
  const cell_class = "max-w-[220px] truncate border-b border-line px-2.5 py-1.5 text-left";

  return (
    <details>
      <summary className="cursor-pointer text-sm font-semibold text-accent">First rows of your feed</summary>
      <div className="mt-2.5 overflow-x-auto rounded-md border border-line">
        <table className="border-collapse font-mono text-xs">
          <thead>
            <tr>
              {shown.map((column) => (
                <th key={column} className={`${cell_class} bg-surface-2`}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 5).map((row, index) => (
              <tr key={index}>
                {shown.map((column) => (
                  <td key={column} title={row[column]} className={cell_class}>
                    {row[column]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
