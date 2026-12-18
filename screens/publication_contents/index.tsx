"use client";

import { useParams } from "next/navigation";
import { PublicationHeader } from "@/components/publication_header";
import { PublicationNotFound } from "@/components/publication_not_found";
import { StudioPage } from "@/components/studio_page";
import { ApiRequestError } from "@/common/api_client";
import { has_edit_rights } from "@/common/roles";
import { usePages, usePublication } from "@/hooks/queries/use_publications";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { TocEditor } from "./toc_editor";

/** The table of contents readers open from the reader's sidebar. */
export function PublicationContentsScreen() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const workspace = useWorkspace(ws);
  const publication = usePublication(id);
  const pages = usePages(id, publication.data?.processingStatus === "ready");

  if (publication.error instanceof ApiRequestError && publication.error.status === 404) return <PublicationNotFound ws={ws} />;
  if (!publication.data) return null;

  const current = publication.data;

  return (
    <StudioPage className="max-w-[1000px] gap-3.5">
      <title>{`${current.name} · Contents`}</title>
      <PublicationHeader ws={ws} id={id} name={current.name} tab="contents" description="The table of contents readers open from the viewer's sidebar. Each entry jumps to its page." />
      {/* Keyed by the saved contents: after saving, the form starts from what was stored. */}
      <TocEditor key={JSON.stringify(current.toc)} ws={ws} publication={current} pages={pages.data ?? []} editable={has_edit_rights(workspace.data?.role)} />
    </StudioPage>
  );
}
