import { useQuery } from "@tanstack/react-query";
import { EXTERNAL_API_BASE } from "@/common/api_client";
import type { OpenapiSpec } from "@/common/openapi";

/** The external API's OpenAPI spec. It only changes with a deploy, so it is fetched once. */
export function useApiSpec() {
  return useQuery({
    queryKey: ["api-spec"],
    queryFn: async () => {
      const response = await fetch(`${EXTERNAL_API_BASE}/openapi.json`);
      if (!response.ok) throw new Error("Could not load the API reference.");
      return (await response.json()) as OpenapiSpec;
    },
    staleTime: Infinity,
  });
}
