"use client";

import Link from "next/link";
import { EndpointTable } from "@/components/api_reference";
import { DocSection } from "@/components/doc_section";
import { listOperations } from "@/common/openapi";
import { useApiSpec } from "@/hooks/queries/use_api_spec";
import { Alert, Skeleton } from "@/ui";

/** Every endpoint an API key can call, read from the live OpenAPI spec. */
export function EndpointsSection({ ws }: { ws: string }) {
  const spec = useApiSpec();

  return (
    <DocSection id="endpoints" title="Endpoints for API keys">
      <p>
        Paths are relative to the base URL. Other endpoints of the studio only accept a signed-in person. Each path opens its entry in the <Link href="/docs/api">full API reference</Link>, and
        tools can read the spec at <a href="/api/v1/openapi.json">/api/v1/openapi.json</a>.
      </p>
      {spec.error ? <Alert tone="bad">{spec.error.message}</Alert> : spec.data ? <EndpointTable operations={listOperations(spec.data)} ws={ws} /> : <Skeleton className="h-48" />}
    </DocSection>
  );
}
