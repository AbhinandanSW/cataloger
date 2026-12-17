"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { ApiRequestError, apiFetch } from "@/common/api_client";
import type { ArchiveResponse } from "@/types/api";

/** Public archive: every live publication of a workspace, newest first. */
export function ArchiveScreen() {
  const { workspace } = useParams<{ workspace: string }>();
  const archive = useQuery({
    queryKey: ["archive", workspace],
    queryFn: () => apiFetch<ArchiveResponse>(`/v/${workspace}/publications`),
    retry: false,
  });
  const data = archive.data;

  if (archive.error) {
    const missing = archive.error instanceof ApiRequestError && archive.error.status === 404;
    return (
      <Page>
        <div className="mx-auto max-w-[1120px] pt-20 text-center text-[#5b6b62]">
          <h1 className="text-reader-ink">{missing ? "Nothing here" : "Something went wrong"}</h1>
          <p>{missing ? "This address does not belong to any publisher." : "Please reload the page."}</p>
        </div>
      </Page>
    );
  }

  return (
    <Page>
      <title>{data ? `${data.workspace.name} · Publications` : "Publications"}</title>
      <header className="mx-auto mb-8 flex max-w-[1120px] items-center gap-4">
        <span aria-hidden="true" className="grid size-[52px] place-items-center rounded-[14px] bg-reader-accent text-2xl font-bold text-white">
          {(data?.workspace.name ?? workspace).slice(0, 1).toUpperCase()}
        </span>
        <div>
          <h1 className="m-0 text-[26px]">{data?.workspace.name ?? " "}</h1>
          <p className="mt-0.5 text-base text-[#5b6b62]">{data ? `${data.items.length} publication${data.items.length === 1 ? "" : "s"}` : "Loading…"}</p>
        </div>
      </header>

      {data?.items.length === 0 && <p className="mx-auto max-w-[1120px] text-[#5b6b62]">No publications yet. Come back soon.</p>}

      <ul className="mx-auto grid max-w-[1120px] list-none grid-cols-2 gap-x-3.5 gap-y-5 p-0 min-[601px]:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] min-[601px]:gap-x-7 min-[601px]:gap-y-8">
        {data?.items.map((item) => (
          <li key={item.slug}>
            <Link href={`/v/${workspace}/${item.slug}`} className="group flex flex-col gap-1.5 text-inherit no-underline">
              <span className="grid aspect-[3/4] place-items-center overflow-hidden rounded-sm bg-[#e7ece9] transition-transform group-hover:-translate-y-1">
                {item.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- cover from our API
                  <img src={item.coverUrl} alt="" loading="lazy" className="size-full bg-white object-contain shadow-[0_1px_2px_rgba(15,36,26,0.12),0_10px_24px_rgba(15,36,26,0.14)]" />
                ) : (
                  <span className="font-bold text-[#9aa8a0]">PDF</span>
                )}
              </span>
              <b className="text-[15px] group-hover:text-reader-accent">
                {item.locked && (
                  <span title="Password protected" aria-label="Password protected" className="text-sm">
                    🔒{" "}
                  </span>
                )}
                {item.name}
              </b>
              <small className="text-[12.5px] text-[#5b6b62]">
                {item.pageCount} pages
                {item.publishedAt && ` · ${new Date(item.publishedAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })}`}
              </small>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}

function Page({ children }: { children: ReactNode }) {
  return <main className="min-h-screen bg-[#f6f8f7] px-4 py-7 text-reader-ink min-[601px]:px-8 min-[601px]:pb-[72px] min-[601px]:pt-12">{children}</main>;
}
