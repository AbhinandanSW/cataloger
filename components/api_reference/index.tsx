"use client";

import { group_by_tag } from "@/common/openapi";
import { useApiSpec } from "@/hooks/queries/use_api_spec";
import { Alert, Skeleton } from "@/ui";
import { OperationCard } from "./operation_card";

export { EndpointTable } from "./endpoint_table";

/** The full external API reference, read from the live OpenAPI spec and grouped by tag. */
export function ApiReference() {
  const spec = useApiSpec();

  if (spec.error) return <Alert tone="bad">{spec.error.message}</Alert>;
  if (!spec.data) return <Skeleton className="h-64" />;

  return (
    <div className="flex flex-col gap-8">
      {group_by_tag(spec.data).map((group) => (
        <section key={group.tag} id={group.tag.toLowerCase()} aria-label={group.tag} className="flex scroll-mt-4 flex-col gap-3">
          <h2 className="text-lg">{group.tag}</h2>
          {group.operations.map((operation) => (
            <OperationCard key={operation.method + operation.path} operation={operation} />
          ))}
        </section>
      ))}
    </div>
  );
}
