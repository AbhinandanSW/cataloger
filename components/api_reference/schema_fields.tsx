import type { Parameter } from "@/common/openapi";
import { Chip } from "@/ui";

type Field = { name: string; type?: string; required: boolean; description?: string; values?: unknown[] };

/** Parameters or body fields as a list: name, type, whether it is required, what it means. */
export function SchemaFields({ title, fields }: { title: string; fields: Field[] }) {
  if (fields.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-faint">{title}</h4>
      <dl className="m-0 flex flex-col divide-y divide-line rounded-md border border-line">
        {fields.map((field) => (
          <div key={field.name} className="grid gap-1 px-3 py-2 sm:grid-cols-[200px_1fr]">
            <dt className="flex flex-wrap items-center gap-1.5">
              <code className="font-semibold">{field.name}</code>
              {field.type && <span className="text-xs text-muted">{field.type}</span>}
              {field.required && <Chip tone="warn">required</Chip>}
            </dt>
            <dd className="m-0 text-sm text-muted">
              {field.description}
              {field.values && <span className="block text-xs">One of: {field.values.map(String).join(", ")}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function parameter_fields(parameters: Parameter[], place: Parameter["in"]): Field[] {
  return parameters
    .filter((parameter) => parameter.in === place)
    .map((parameter) => ({ name: parameter.name, type: parameter.schema?.type, required: parameter.required, description: parameter.description ?? parameter.schema?.description, values: parameter.schema?.enum }));
}
