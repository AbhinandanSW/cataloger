import { operation_anchor, type ApiOperation } from "@/common/openapi";
import { Box, Chip, MethodBadge } from "@/ui";
import { SchemaFields, parameter_fields } from "./schema_fields";

/** One endpoint of the reference: what it does, its parameters and body, and what it returns. */
export function OperationCard({ operation }: { operation: ApiOperation }) {
  const body_fields = Object.entries(operation.body?.properties ?? {}).map(([name, schema]) => ({
    name,
    type: schema.type,
    required: operation.body?.required?.includes(name) ?? false,
    description: schema.description,
    values: schema.enum,
  }));

  return (
    <Box as="article" id={operation_anchor(operation)} className="flex scroll-mt-4 flex-col gap-3 px-5 py-4">
      <header className="flex flex-wrap items-center gap-2.5">
        <MethodBadge method={operation.method} />
        <code className="font-semibold">{operation.path}</code>
        <Chip tone={operation.access === "write" ? "warn" : "neutral"} className="ml-auto">
          {operation.access} key
        </Chip>
      </header>
      <div className="flex flex-col gap-1">
        <h3 className="text-[15px]">{operation.summary}</h3>
        {operation.description && <p className="text-sm text-muted">{operation.description}</p>}
      </div>
      <SchemaFields title="Path" fields={parameter_fields(operation.parameters, "path")} />
      <SchemaFields title="Query" fields={parameter_fields(operation.parameters, "query")} />
      <SchemaFields title="Body (JSON)" fields={body_fields} />
      <p className="text-sm">
        <b>Returns</b> <span className="text-muted">{operation.returns}</span>
      </p>
    </Box>
  );
}
