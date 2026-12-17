"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

/**
 * App-wide client providers. React Query defaults: data counts as fresh for 30 s, one retry,
 * no refetch on window focus (pages refetch after their own changes instead).
 */
export function Providers({ children }: { children: ReactNode }) {
  const [query_client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } }),
  );
  return <QueryClientProvider client={query_client}>{children}</QueryClientProvider>;
}
