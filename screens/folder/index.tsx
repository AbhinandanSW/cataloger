"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { EmptyState } from "@/components/empty_state";
import { PublicationList } from "@/components/publication_list";
import { folder_path } from "@/common/folder_tree";
import { has_edit_rights } from "@/common/roles";
import { useFolders } from "@/hooks/queries/use_folders";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { Subfolders } from "./subfolders";

/** One folder: its subfolders and its publications. */
export function FolderScreen() {
  const { workspace: ws, folderId: folder_id } = useParams<{ workspace: string; folderId: string }>();
  const workspace = useWorkspace(ws);
  const folders = useFolders(ws);

  if (folders.isPending) return null;

  const path = folder_path(folders.data ?? [], folder_id);
  const folder = path.at(-1);

  if (!folder) {
    return (
      <div className="p-4 min-[761px]:px-8 min-[761px]:pb-14 min-[761px]:pt-7">
        <EmptyState title="Folder not found" action={<Link href={`/w/${ws}`}>Back to all publications</Link>}>
          It may have been deleted or moved.
        </EmptyState>
      </div>
    );
  }

  const crumbs = (
    <nav aria-label="Breadcrumb">
      <Link href={`/w/${ws}`}>All publications</Link>
      {path.slice(0, -1).map((parent) => (
        <span key={parent.id}>
          {" / "}
          <Link href={`/w/${ws}/folders/${parent.id}`}>{parent.name}</Link>
        </span>
      ))}
    </nav>
  );

  return (
    <>
      <title>{`${folder.name} · ${workspace.data?.workspace.name ?? "WizCatalog"}`}</title>
      <PublicationList ws={ws} title={folder.name} crumbs={crumbs} folderId={folder.id} canEdit={has_edit_rights(workspace.data?.role)}>
        {folder.children.length > 0 && <Subfolders ws={ws} folders={folder.children} />}
      </PublicationList>
    </>
  );
}
