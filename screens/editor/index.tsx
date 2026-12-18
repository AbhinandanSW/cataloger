"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ApiRequestError } from "@/common/api_client";
import { can } from "@/common/roles";
import { useEditorStore } from "@/stores/use_editor_store";
import { usePages, usePublication } from "@/hooks/queries/use_publications";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import type { PublicationDetail } from "@/types/api";
import { PanelRightOpen } from "lucide-react";
import { useLocalFlag } from "@/hooks/use_local_flag";
import { PageList } from "./page_list";
import { Properties } from "./properties";
import { Stage } from "./stage";
import { TopBar } from "./top_bar";
import { useAutosave } from "./use_autosave";
import { useEditorShortcuts } from "./use_editor_shortcuts";

/**
 * The hotspot editor (/w/<workspace>/p/<id>/edit). This file loads the publication and its
 * pages and shows a message while it cannot be edited (loading, converting, no access).
 * Once ready it lays out the parts: TopBar (save state, publish), PageList (page thumbnails, on
 * the left), Stage (draw and move hotspots, with the ActionBar of tools, undo, zoom and
 * selection actions floating under the pages) and Properties (the form for the selected
 * hotspot, on the right; it can be closed). Saving and keyboard shortcuts are handled by use_autosave and
 * use_editor_shortcuts.
 */
export function EditorScreen() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const pub = usePublication(id);
  const workspace = useWorkspace(ws);
  const ready = pub.data?.processingStatus === "ready";
  const pages_query = usePages(id, ready);
  const loaded_for = useEditorStore((state) => state.publicationId);

  useEffect(() => {
    if (pages_query.data && loaded_for !== id) useEditorStore.getState().load(id, pages_query.data, pub.data!.layout);
  }, [pages_query.data, loaded_for, id, pub.data]);

  if (pub.error instanceof ApiRequestError && pub.error.status === 404) {
    return (
      <Message>
        <p>This publication does not exist or you do not have access.</p>
        <Link href={`/w/${ws}`}>Back to publications</Link>
      </Message>
    );
  }
  if (!pub.data) return <Message>Loading editor…</Message>;

  const data = pub.data;

  if (workspace.data && !can(workspace.data.role, "publications.edit")) {
    return (
      <Message>
        <title>{`${data.name} · Editor`}</title>
        <h1 className="text-2xl font-semibold">View-only access</h1>
        <p className="text-sm text-muted">Your role in this workspace is {workspace.data.role}. Ask an admin for editor access to change hotspots.</p>
        <Link href={`/w/${ws}/p/${id}/preview`}>Open the preview</Link>
        <Link href={`/w/${ws}/p/${id}`}>Back to the publication</Link>
      </Message>
    );
  }

  if (!ready) {
    return (
      <Message>
        <title>{`${data.name} · Editor`}</title>
        {data.processingStatus === "failed" ? (
          <>
            <h1 className="text-2xl font-semibold">Conversion failed</h1>
            <p className="text-sm text-muted">{data.processingError}</p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold">Converting your PDF…</h1>
            <p className="text-sm text-muted">{data.pageCount ? `${data.processingProgress} of ${data.pageCount} pages done` : "Waiting for the converter"}</p>
            <div className="h-1.5 w-[280px] overflow-hidden rounded-[3px] bg-line">
              <i className="block h-full bg-mint transition-[width] duration-300" style={{ width: `${data.pageCount ? (data.processingProgress / data.pageCount) * 100 : 5}%` }} />
            </div>
          </>
        )}
        <Link href={`/w/${ws}`}>Back to publications</Link>
      </Message>
    );
  }

  if (loaded_for !== id) return <Message>Loading pages…</Message>;
  return <EditorLoaded ws={ws} pub={data} />;
}

/** A centred message on the editor's paper background. */
function Message({ children }: { children: ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-3 bg-paper p-6 text-center text-ink">{children}</div>;
}

function EditorLoaded({ ws, pub }: { ws: string; pub: PublicationDetail }) {
  const save_state = useAutosave(pub.id, pub.pageCount);
  useEditorShortcuts(pub.pageCount);
  const [panel_closed, set_panel_closed] = useLocalFlag("fb_editor_panel_closed");
  const selected = useEditorStore((state) => state.selected);

  // Selecting a hotspot opens the panel again: its settings are there.
  useEffect(() => {
    if (selected) set_panel_closed(false);
  }, [selected, set_panel_closed]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-paper text-ink select-none">
      <title>{`${pub.name} · Editor`}</title>
      <TopBar ws={ws} pub={pub} save_state={save_state} />
      <div className="flex min-h-0 flex-1 bg-desk">
        <PageList layout={pub.layout} />
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <Stage layout={pub.layout} />
          {panel_closed && (
            <button
              type="button"
              onClick={() => set_panel_closed(false)}
              aria-label="Show the hotspot panel"
              title="Show the hotspot panel"
              className="absolute top-3.5 right-3.5 z-3 hidden size-10 cursor-pointer place-items-center rounded-xl border border-line bg-surface text-ink shadow-float hover:bg-surface-2 min-[901px]:grid"
            >
              <PanelRightOpen size={18} strokeWidth={1.8} />
            </button>
          )}
        </div>
        {!panel_closed && <Properties page_count={pub.pageCount} layout={pub.layout} onClose={() => set_panel_closed(true)} />}
      </div>
    </div>
  );
}
