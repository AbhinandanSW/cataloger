"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import type { ArchiveResponse } from "@/types/api";
import { apiFetch, ApiRequestError } from "@/utils/apiClient";
import styles from "./page.module.css";

/** Public archive: every live publication of a workspace, newest first. */
export default function ArchivePage() {
  return (
    <Suspense fallback={<main className={styles.page} />}>
      <Archive />
    </Suspense>
  );
}

function Archive() {
  const { workspace } = useParams<{ workspace: string }>();
  const archive = useQuery({
    queryKey: ["archive", workspace],
    queryFn: () => apiFetch<ArchiveResponse>(`/v/${workspace}/publications`),
    retry: false,
  });

  if (archive.error) {
    const missing = archive.error instanceof ApiRequestError && archive.error.status === 404;
    return (
      <main className={styles.page}>
        <div className={styles.message}>
          <h1>{missing ? "Nothing here" : "Something went wrong"}</h1>
          <p>{missing ? "This address does not belong to any publisher." : "Please reload the page."}</p>
        </div>
      </main>
    );
  }
  const data = archive.data;
  return (
    <main className={styles.page}>
      <title>{data ? `${data.workspace.name} · Publications` : "Publications"}</title>
      <header className={styles.head}>
        <span className={styles.logo} aria-hidden="true">
          {(data?.workspace.name ?? workspace).slice(0, 1).toUpperCase()}
        </span>
        <div>
          <h1>{data?.workspace.name ?? " "}</h1>
          <p>{data ? `${data.items.length} publication${data.items.length === 1 ? "" : "s"}` : "Loading…"}</p>
        </div>
      </header>
      {data && data.items.length === 0 && <p className={styles.empty}>No publications yet. Come back soon.</p>}
      <ul className={styles.grid}>
        {data?.items.map((item) => (
          <li key={item.slug}>
            <Link href={`/v/${workspace}/${item.slug}`} className={styles.item}>
              <span className={styles.cover}>
                {item.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- cover from our API
                  <img src={item.coverUrl} alt="" loading="lazy" />
                ) : (
                  <span className={styles.placeholder}>PDF</span>
                )}
              </span>
              <b>
                {item.locked && (
                  <span className={styles.lock} title="Password protected" aria-label="Password protected">
                    🔒{" "}
                  </span>
                )}
                {item.name}
              </b>
              <small>
                {item.pageCount} pages
                {item.publishedAt && ` · ${new Date(item.publishedAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })}`}
              </small>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
