"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { PublicationList } from "@/components/PublicationList/PublicationList";
import { useFolders } from "@/hooks/useFolders";
import { useWorkspace } from "@/hooks/useWorkspace";
import { folderPath } from "@/utils/folderTree";
import { hasEditRights } from "@/utils/roles";
import styles from "./page.module.css";

export default function FolderPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <FolderView />
    </Suspense>
  );
}

function FolderView() {
  const { workspace: ws, folderId } = useParams<{ workspace: string; folderId: string }>();
  const workspace = useWorkspace(ws);
  const folders = useFolders(ws);

  if (folders.isPending) return <div className={styles.page} />;

  const path = folderPath(folders.data ?? [], folderId);
  const folder = path.at(-1);

  if (!folder) {
    return (
      <div className={styles.page}>
        <EmptyState title="Folder not found" action={<Link href={`/w/${ws}`}>Back to all publications</Link>}>
          It may have been deleted or moved.
        </EmptyState>
      </div>
    );
  }

  const crumbs = (
    <nav aria-label="Breadcrumb">
      <Link href={`/w/${ws}`}>All publications</Link>
      {path.slice(0, -1).map((p) => (
        <span key={p.id}>
          {" / "}
          <Link href={`/w/${ws}/folders/${p.id}`}>{p.name}</Link>
        </span>
      ))}
    </nav>
  );

  return (
    <>
      <title>{`${folder.name} · ${workspace.data?.workspace.name ?? "Flipbook Studio"}`}</title>
      <PublicationList
        ws={ws}
        title={folder.name}
        crumbs={crumbs}
        folderId={folder.id}
        canEdit={hasEditRights(workspace.data?.role)}
      >
        {folder.children.length > 0 && (
          <section className={styles.subfolders} aria-label="Subfolders">
            {folder.children.map((c) => (
              <Link key={c.id} href={`/w/${ws}/folders/${c.id}`} className={styles.subfolder}>
                <span className={styles.icon} aria-hidden="true" />
                <span>{c.name}</span>
                <small>{c.publicationCount}</small>
              </Link>
            ))}
          </section>
        )}
      </PublicationList>
    </>
  );
}
