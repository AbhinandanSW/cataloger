"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useEditorStore } from "@/hooks/useEditorStore";
import { usePages, usePublication } from "@/hooks/usePublications";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { PublicationDetail } from "@/types/api";
import { ApiRequestError } from "@/utils/apiClient";
import { can } from "@/utils/roles";
import { PageStrip } from "./_components/PageStrip";
import { Properties } from "./_components/Properties";
import { Stage } from "./_components/Stage";
import { ToolRail } from "./_components/ToolRail";
import { TopBar } from "./_components/TopBar";
import { useAutosave } from "./_components/useAutosave";
import { useEditorShortcuts } from "./_components/useEditorShortcuts";
import styles from "./page.module.css";

/**
 * Hotspot editor (/w/<ws>/p/<id>/edit). This file loads the publication; the parts live in _components/:
 * TopBar (save state, publish), ToolRail (hotspot tools), Stage + PageCanvas (draw and move hotspots),
 * PageStrip (page thumbnails), Properties (form for the selected hotspot), useAutosave, useEditorShortcuts.
 */

export default function EditPublicationPage() {
  return (
    <Suspense fallback={<div className={styles.center}>Loading editor…</div>}>
      <Editor />
    </Suspense>
  );
}

function Editor() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const pub = usePublication(id);
  const workspace = useWorkspace(ws);
  const ready = pub.data?.processingStatus === "ready";
  const pagesQuery = usePages(id, ready);
  const loadedFor = useEditorStore((s) => s.publicationId);

  useEffect(() => {
    if (pagesQuery.data && loadedFor !== id)
      useEditorStore.getState().load(id, pagesQuery.data, pub.data!.layout);
  }, [pagesQuery.data, loadedFor, id, pub.data]);

  if (pub.error instanceof ApiRequestError && pub.error.status === 404) {
    return (
      <div className={styles.center}>
        <p>This publication does not exist or you do not have access.</p>
        <Link href={`/w/${ws}`}>Back to publications</Link>
      </div>
    );
  }
  if (!pub.data) return <div className={styles.center}>Loading editor…</div>;

  if (workspace.data && !can(workspace.data.role, "publications.edit")) {
    return (
      <div className={styles.center}>
        <title>{`${pub.data.name} · Editor`}</title>
        <h1>View-only access</h1>
        <p className={styles.muted}>
          Your role in this workspace is {workspace.data.role}. Ask an admin for
          editor access to change hotspots.
        </p>
        <Link href={`/w/${ws}/p/${id}/preview`}>Open the preview</Link>
        <Link href={`/w/${ws}/p/${id}`}>Back to the publication</Link>
      </div>
    );
  }

  if (!ready) {
    const p = pub.data;
    return (
      <div className={styles.center}>
        <title>{`${p.name} · Editor`}</title>
        {p.processingStatus === "failed" ? (
          <>
            <h1>Conversion failed</h1>
            <p className={styles.muted}>{p.processingError}</p>
          </>
        ) : (
          <>
            <h1>Converting your PDF…</h1>
            <p className={styles.muted}>
              {p.pageCount
                ? `${p.processingProgress} of ${p.pageCount} pages done`
                : "Waiting for the converter"}
            </p>
            <div className={styles.progress}>
              <i
                style={{
                  width: `${p.pageCount ? (p.processingProgress / p.pageCount) * 100 : 5}%`,
                }}
              />
            </div>
          </>
        )}
        <Link href={`/w/${ws}`}>Back to publications</Link>
      </div>
    );
  }

  if (loadedFor !== id)
    return <div className={styles.center}>Loading pages…</div>;
  return <EditorLoaded ws={ws} pub={pub.data} />;
}

function EditorLoaded({ ws, pub }: { ws: string; pub: PublicationDetail }) {
  const saveState = useAutosave(pub.id, pub.pageCount);
  useEditorShortcuts(pub.pageCount);
  return (
    <div className={styles.editor}>
      <title>{`${pub.name} · Editor`}</title>
      <TopBar ws={ws} pub={pub} saveState={saveState} />
      <div className={styles.body}>
        <ToolRail />
        <div className={styles.center2}>
          <Stage layout={pub.layout} />
          <PageStrip layout={pub.layout} />
        </div>
        <Properties pageCount={pub.pageCount} layout={pub.layout} />
      </div>
    </div>
  );
}
