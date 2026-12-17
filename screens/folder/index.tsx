"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { EmptyState } from "@/components/empty_state";
import { PublicationList } from "@/components/publication_list";
import { folderPath } from "@/common/folder_tree";
import { hasEditRights } from "@/common/roles";
import { useFolders } from "@/hooks/queries/use_folders";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { Subfolders } from "./subfolders";

/** One folder: its subfolders and its publications. */
export function FolderScreen() {
  const { workspace: ws, folderId: folder_id } = useParams<{ workspace: string; folderId: string }>();
  const workspace = useWorkspace(ws);
  const folders = useFolders(ws);

  if (folders.isPending) return null;

  const path = folderPath(folders.data ?? [], folder_id);
  const folder = path.at(-1);

  if (!folder) {
    return (
      <div className="px-8 pb-14 pt-7">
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
      <title>{`${folder.name} · ${workspace.data?.workspace.name ?? "Catorella"}`}</title>
      <PublicationList ws={ws} title={folder.name} crumbs={crumbs} folderId={folder.id} canEdit={hasEditRights(workspace.data?.role)}>
        {folder.children.length > 0 && <Subfolders ws={ws} folders={folder.children} />}
      </PublicationList>
    </>
  );
}
