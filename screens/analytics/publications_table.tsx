import Link from "next/link";
import { StatusPill } from "@/components/status_pill";
import type { WorkspaceAnalytics } from "@/types/api";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui";

const COLUMNS = [
  { key: "views", label: "Views" },
  { key: "visitors", label: "Readers" },
  { key: "pageViews", label: "Page views" },
  { key: "hotspotClicks", label: "Hotspot clicks" },
  { key: "productClicks", label: "Product opens" },
  { key: "shopClicks", label: "To shop" },
] as const;

/** The period's numbers per publication; each name opens that publication's analytics. */
export function PublicationsTable({ ws, rows }: { ws: string; rows: WorkspaceAnalytics["publications"] }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[15px]">By publication</h2>
      <Table>
        <TableHead>
          <TableRow>
            <TableHeader>Publication</TableHeader>
            {COLUMNS.map((column) => (
              <TableHeader key={column.key} align="right">
                {column.label}
              </TableHeader>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <span className="flex items-center gap-2.5">
                  <Link href={`/w/${ws}/p/${row.id}/analytics`} className="font-semibold text-ink no-underline hover:text-accent">
                    {row.name}
                  </Link>
                  <StatusPill status={row.status} />
                </span>
              </TableCell>
              {COLUMNS.map((column) => (
                <TableCell key={column.key} align="right">
                  {row[column.key].toLocaleString()}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length === 0 && <p className="p-4 text-center text-muted">No publications yet.</p>}
    </section>
  );
}
