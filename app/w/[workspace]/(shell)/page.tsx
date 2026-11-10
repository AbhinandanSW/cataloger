"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { PublicationList } from "@/components/PublicationList/PublicationList";
import { useWorkspace } from "@/hooks/useWorkspace";
import { hasEditRights } from "@/utils/roles";
import styles from "./page.module.css";

export default function PublicationsPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Publications />
    </Suspense>
  );
}

function Publications() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const name = workspace.data?.workspace.name ?? "";

  return (
    <>
      <title>{`Publications · ${name || "Flipbook Studio"}`}</title>
      <PublicationList ws={ws} title="All publications" crumbs={name} canEdit={hasEditRights(workspace.data?.role)} />
    </>
  );
}
