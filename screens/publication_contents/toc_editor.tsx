"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { useUnsavedChangesWarning } from "@/hooks/use_unsaved_changes_warning";
import { usePdfOutline, useSaveToc } from "@/hooks/queries/use_page_manager";
import type { EditorPage, PublicationDetail } from "@/types/api";
import type { TocEntry } from "@/types/overlay";
import { Box, Button } from "@/ui";
import { ImportDialog } from "./import_dialog";
import { PublishNote } from "./publish_note";
import { TocRow } from "./toc_row";

const new_id = () => Math.random().toString(36).slice(2, 10);

type TocEditorProps = { ws: string; publication: PublicationDetail; pages: EditorPage[]; editable: boolean };

/** Edits the table of contents as a draft, then saves it in one go. */
export function TocEditor({ ws, publication, pages, editable }: TocEditorProps) {
  const [entries, set_entries] = useState<TocEntry[]>(publication.toc);
  const [found, set_found] = useState<TocEntry[] | null>(null);
  const [focus_id, set_focus_id] = useState<string | null>(null);
  const save = useSaveToc(ws, publication.id);
  const outline = usePdfOutline(publication.id);
  const dirty = JSON.stringify(entries) !== JSON.stringify(publication.toc);
  const invalid = entries.some((entry) => !entry.title.trim() || !(entry.page >= 1 && entry.page <= publication.pageCount));
  useUnsavedChangesWarning(dirty);

  const update = (index: number, fields: Partial<TocEntry>) => set_entries(entries.map((entry, at) => (at === index ? { ...entry, ...fields } : entry)));

  const move = (index: number, direction: -1 | 1) => {
    const next = [...entries];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    set_entries(next);
  };

  const add = () => {
    const last = entries.at(-1);
    const entry = { id: new_id(), title: "", page: Math.min((last?.page ?? 0) + 1, publication.pageCount), level: last?.level ?? 0 };
    set_entries([...entries, entry]);
    set_focus_id(entry.id); // type the title right away
  };

  async function import_outline() {
    const bookmarks = await outline.mutateAsync();
    if (entries.length === 0) set_entries(bookmarks);
    else set_found(bookmarks);
  }

  return (
    <>
      <Box padding="none" className="sticky top-0 z-5 flex flex-wrap items-center gap-2 px-3 py-2.5">
        <span className="mr-1 text-sm text-muted">
          {entries.length} entr{entries.length === 1 ? "y" : "ies"}
        </span>
        {editable && (
          <>
            <Button size="sm" onClick={() => import_outline().catch(() => {})} disabled={outline.isPending || publication.processingStatus !== "ready"}>
              {outline.isPending ? "Reading PDF…" : "Import PDF bookmarks"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => set_entries([...entries].sort((a, b) => a.page - b.page))} disabled={entries.length < 2}>
              Sort by page
            </Button>
          </>
        )}
        <span className="flex-1" />
        {dirty && <span className="text-[12.5px] font-semibold text-warn">Unsaved changes</span>}
        {editable && (
          <>
            <Button size="sm" onClick={() => set_entries(publication.toc)} disabled={!dirty || save.isPending}>
              Discard
            </Button>
            <Button size="sm" variant="primary" onClick={() => save.mutate(entries)} disabled={!dirty || invalid || save.isPending}>
              {save.isPending ? "Saving…" : "Save contents"}
            </Button>
          </>
        )}
      </Box>

      <FormError error={save.error ?? outline.error} />
      {editable && !dirty && <PublishNote ws={ws} publication={publication} />}
      {outline.data?.length === 0 && <p className="text-sm text-muted">This PDF has no bookmarks to import.</p>}

      {entries.length === 0 ? (
        <Box tone="dashed" className="flex flex-col items-start gap-2.5 p-7">
          <b>No contents yet</b>
          <p className="text-sm text-muted">Add chapters by hand, or import the bookmarks saved in your PDF. Readers only see a Contents button when there are entries.</p>
          {editable && (
            <Button variant="primary" onClick={add}>
              + Add entry
            </Button>
          )}
        </Box>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {entries.map((entry, index) => (
            <TocRow
              key={entry.id}
              entry={entry}
              index={index}
              total={entries.length}
              page={pages[entry.page - 1]}
              pageCount={publication.pageCount}
              editable={editable}
              autoFocus={entry.id === focus_id}
              onChange={(fields) => update(index, fields)}
              onMove={(direction) => move(index, direction)}
              onRemove={() => set_entries(entries.filter((_, at) => at !== index))}
            />
          ))}
        </ol>
      )}

      {editable && entries.length > 0 && (
        <Button className="self-start" onClick={add}>
          + Add entry
        </Button>
      )}
      <p className="text-sm text-muted">Changes are part of the draft: readers see them after you publish.</p>

      <ImportDialog
        found={found}
        current={entries.length}
        onClose={() => set_found(null)}
        onAppend={() => {
          set_entries([...entries, ...(found ?? [])]);
          set_found(null);
        }}
        onReplace={() => {
          set_entries(found ?? []);
          set_found(null);
        }}
      />
    </>
  );
}
