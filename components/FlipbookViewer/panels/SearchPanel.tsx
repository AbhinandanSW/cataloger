"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { apiFetch } from "@/utils/apiClient";
import styles from "../FlipbookViewer.module.css";

/**
 * Sidebar: full-text search across pages.
 */

export function SearchPanel({
  ws,
  slug,
  onPick,
}: {
  ws: string;
  slug: string;
  onPick: (page: number) => void;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const results = useQuery({
    queryKey: ["viewer-search", ws, slug, term],
    queryFn: () =>
      apiFetch<{ pageNumber: number; snippet: string }[]>(
        `/v/${ws}/${slug}/search?q=${encodeURIComponent(term)}`,
      ),
    enabled: term.length >= 2,
  });
  return (
    <div className={styles.searchPanel}>
      <input
        type="search"
        autoFocus
        placeholder="Search this publication"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search"
      />
      {term.length >= 2 && results.data?.length === 0 && (
        <p className={styles.muted}>No results for “{term}”.</p>
      )}
      <ul>
        {results.data?.map((r) => (
          <li key={r.pageNumber}>
            <button type="button" onClick={() => onPick(r.pageNumber)}>
              <b>Page {r.pageNumber}</b>
              <span>{r.snippet}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
