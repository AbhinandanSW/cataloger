"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { FormError } from "@/components/form_error";
import { PublicationHeader } from "@/components/publication_header";
import { PublicationNotFound } from "@/components/publication_not_found";
import { StudioPage } from "@/components/studio_page";
import { ApiRequestError } from "@/common/api_client";
import { has_edit_rights } from "@/common/roles";
import { is_converting, usePages, usePublication } from "@/hooks/queries/use_publications";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { button_class } from "@/ui";
import { Board } from "./board";
import { ConvertingBanner } from "./converting_banner";

/** Reorder, delete, add and replace the publication's pages. */
export function PublicationPagesScreen() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const workspace = useWorkspace(ws);
  const publication = usePublication(id);
  const pages = usePages(id, Boolean(publication.data));
  const converting = Boolean(publication.data && is_converting(publication.data));

  // When a conversion (add pages or replace PDF) finishes, load the new pages.
  const was_converting = useRef(false);
  const refetch_pages = pages.refetch;
  useEffect(() => {
    if (was_converting.current && !converting) void refetch_pages();
    was_converting.current = converting;
  }, [converting, refetch_pages]);

  if (publication.error instanceof ApiRequestError && publication.error.status === 404) return <PublicationNotFound ws={ws} />;
  if (!publication.data) return null;

  const current = publication.data;
  const ready = current.processingStatus === "ready";

  return (
    <StudioPage className="max-w-[1400px] gap-4">
      <title>{`${current.name} · Pages`}</title>
      <PublicationHeader
        ws={ws}
        id={id}
        name={current.name}
        tab="pages"
        description="Drag pages to reorder them. Ctrl/⌘-click or Shift-click to select several and move or delete them together."
        actions={
          <Link href={`/w/${ws}/p/${id}/edit`} className={button_class()}>
            Open editor
          </Link>
        }
      />

      {converting && <ConvertingBanner publication={current} />}
      {current.processingError && ready && <FormError error={new Error(current.processingError)} />}
      {current.processingStatus === "failed" && <FormError error={new Error(current.processingError ?? "Conversion failed")} />}

      {pages.data ? (
        // Keyed by the server order: after saving or a conversion the board starts clean.
        <Board key={pages.data.map((page) => page.id).join()} ws={ws} publication={current} pages={pages.data} editable={has_edit_rights(workspace.data?.role) && ready && !converting} />
      ) : (
        <p className="text-sm text-muted">Loading pages…</p>
      )}
    </StudioPage>
  );
}
