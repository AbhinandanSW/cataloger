"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api_fetch } from "@/common/api_client";
import { useDebouncedValue } from "@/hooks/use_debounced_value";

type SearchPanelProps = { ws: string; slug: string; onPick: (page: number) => void };

/** Full-text search across the published pages. */
export function SearchPanel({ ws, slug, onPick }: SearchPanelProps) {
  const [search, set_search] = useState("");
  const term = useDebouncedValue(search.trim(), 300);
  const results = useQuery({
    queryKey: ["viewer-search", ws, slug, term],
    queryFn: () => api_fetch<{ pageNumber: number; snippet: string }[]>(`/v/${ws}/${slug}/search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
  });

  return (
    <div className="flex flex-col gap-2.5">
      <input
        type="search"
        autoFocus
        aria-label="Search"
        placeholder="Search this publication"
        value={search}
        onChange={(event) => set_search(event.target.value)}
        className="rounded-sm border border-reader-line bg-reader-bg px-2.5 py-2 text-reader-ink"
      />
      {term.length >= 2 && results.data?.length === 0 && <p className="text-sm text-reader-muted">No results for “{term}”.</p>}

      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {results.data?.map((result) => (
          <li key={result.pageNumber}>
            <button
              type="button"
              onClick={() => onPick(result.pageNumber)}
              className="flex w-full cursor-pointer flex-col gap-0.5 rounded-sm border-0 bg-reader-bg p-2 text-left text-xs text-reader-ink"
            >
              <b>Page {result.pageNumber}</b>
              <span className="text-reader-muted">{result.snippet}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
