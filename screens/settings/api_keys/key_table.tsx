import { format_date_time } from "@/common/format";
import type { ApiKeySummary } from "@/types/api";
import { Button, Chip, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui";

/** API keys with their access and use. Active keys get a Revoke button. */
export function KeyTable({ keys, onRevoke }: { keys: ApiKeySummary[]; onRevoke?: (key: ApiKeySummary) => void }) {
  return (
    <Table className="[&_td]:whitespace-nowrap">
      <TableHead>
        <TableRow>
          <TableHeader>Name</TableHeader>
          <TableHeader>Key</TableHeader>
          <TableHeader>Access</TableHeader>
          <TableHeader>Created</TableHeader>
          <TableHeader>Last used</TableHeader>
          {onRevoke && (
            <TableHeader>
              <span className="sr-only">Actions</span>
            </TableHeader>
          )}
        </TableRow>
      </TableHead>
      <TableBody>
        {keys.map((key) => (
          <TableRow key={key.id}>
            <TableCell>
              <b>{key.name}</b>
            </TableCell>
            <TableCell>
              <code>{key.prefix}…</code>
            </TableCell>
            <TableCell>
              <Chip tone={key.access === "write" ? "warn" : "neutral"}>{key.access}</Chip>
            </TableCell>
            <TableCell>
              {format_date_time(key.createdAt)}
              {key.createdBy && <small className="text-muted"> · {key.createdBy}</small>}
            </TableCell>
            <TableCell>{key.revokedAt ? `Revoked ${format_date_time(key.revokedAt)}` : key.lastUsedAt ? format_date_time(key.lastUsedAt) : "Never"}</TableCell>
            {onRevoke && (
              <TableCell align="right">
                <Button size="sm" variant="ghost" onClick={() => onRevoke(key)}>
                  Revoke
                </Button>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
