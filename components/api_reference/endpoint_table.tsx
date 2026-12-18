import { operation_anchor, type ApiOperation } from "@/common/openapi";
import { MethodBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui";

/** A compact list of endpoints; each one links to its entry in the full reference (or `linkFor`). */
export function EndpointTable({ operations, ws, linkFor }: { operations: ApiOperation[]; ws?: string; linkFor?: (operation: ApiOperation) => string }) {
  return (
    <Table className="text-sm">
      <TableHead>
        <TableRow>
          <TableHeader>Method</TableHeader>
          <TableHeader>Path</TableHeader>
          <TableHeader>Key</TableHeader>
          <TableHeader>What it does</TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {operations.map((operation) => (
          <TableRow key={operation.method + operation.path} className="[&>td]:align-top">
            <TableCell>
              <MethodBadge method={operation.method} />
            </TableCell>
            <TableCell>
              <a href={linkFor ? linkFor(operation) : `/docs/api#${operation_anchor(operation)}`} className="no-underline hover:underline">
                <code>{ws ? operation.path.replace("{ws}", ws) : operation.path}</code>
              </a>
            </TableCell>
            <TableCell>{operation.access}</TableCell>
            <TableCell>{operation.summary}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
