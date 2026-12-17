"use client";

import { SectionCard } from "@/components/section_card";
import { useFeedRuns } from "@/hooks/queries/use_feeds";
import type { FeedSummary } from "@/types/api";
import { Chip, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui";

const RESULT = {
  ok: { label: "Done", tone: "ok" },
  failed: { label: "Failed", tone: "bad" },
  running: { label: "Running", tone: "warn" },
} as const;

/** Every sync of the feed: what changed and which rows were skipped. Refreshes while one runs. */
export function SyncHistory({ feed }: { feed: FeedSummary }) {
  const runs = useFeedRuns(feed.id, feed.syncing);

  return (
    <SectionCard title="Sync history">
      <Table>
        <TableHead>
          <TableRow>
            <TableHeader>Started</TableHeader>
            <TableHeader>Result</TableHeader>
            <TableHeader align="right">Added</TableHeader>
            <TableHeader align="right">Updated</TableHeader>
            <TableHeader align="right">Removed</TableHeader>
            <TableHeader>Notes</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {runs.data?.map((run) => {
            const result = RESULT[run.status];
            return (
              <TableRow key={run.id} className="[&>td]:align-top">
                <TableCell>{new Date(run.startedAt).toLocaleString()}</TableCell>
                <TableCell>
                  <Chip tone={result.tone}>{result.label}</Chip>
                </TableCell>
                <TableCell align="right" className="text-ok">
                  +{run.added}
                </TableCell>
                <TableCell align="right">{run.updated}</TableCell>
                <TableCell align="right" className="text-bad">
                  −{run.deactivated}
                </TableCell>
                <TableCell>
                  {run.errors.length === 0 ? (
                    <span className="text-muted">—</span>
                  ) : (
                    <details>
                      <summary className="cursor-pointer font-semibold text-warn">
                        {run.errors.length} {run.status === "failed" ? "error" : "skipped rows"}
                      </summary>
                      <ul className="mt-1.5 pl-[18px] text-[12.5px] text-muted">
                        {run.errors.map((error, index) => (
                          <li key={index}>{error.row ? `Row ${error.row}: ${error.message}` : error.message}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {runs.data?.length === 0 && <p className="p-4 text-center text-muted">No syncs yet.</p>}
    </SectionCard>
  );
}
