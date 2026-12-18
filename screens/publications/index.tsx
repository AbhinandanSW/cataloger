"use client";

import { useParams } from "next/navigation";
import { PublicationList } from "@/components/publication_list";
import { has_edit_rights } from "@/common/roles";
import { useWorkspace } from "@/hooks/queries/use_workspace";

/** The workspace home: every publication. */
export function PublicationsScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const name = workspace.data?.workspace.name ?? "";

  return (
    <>
      <title>{`Publications · ${name || "WizCatalog"}`}</title>
      <PublicationList ws={ws} title="All publications" crumbs={name} canEdit={has_edit_rights(workspace.data?.role)} />
    </>
  );
}
