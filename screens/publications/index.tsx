"use client";

import { useParams } from "next/navigation";
import { PublicationList } from "@/components/publication_list";
import { hasEditRights } from "@/common/roles";
import { useWorkspace } from "@/hooks/queries/use_workspace";

/** The workspace home: every publication. */
export function PublicationsScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const name = workspace.data?.workspace.name ?? "";

  return (
    <>
      <title>{`Publications · ${name || "Catorella"}`}</title>
      <PublicationList ws={ws} title="All publications" crumbs={name} canEdit={hasEditRights(workspace.data?.role)} />
    </>
  );
}
