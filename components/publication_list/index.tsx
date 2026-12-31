"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BookOpenText, Plus } from "lucide-react";
import { EmptyState } from "@/components/empty_state";
import { FormError } from "@/components/form_error";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { useDebouncedValue } from "@/hooks/use_debounced_value";
import { useChangePublicationStatus, usePublications } from "@/hooks/queries/use_publications";
import type { PublicationStatus } from "@/types/enums";
import { Button, SearchInput, Skeleton, button_class } from "@/ui";
import { PublicationCard } from "./publication_card";
import { PublicationDialogs, type OpenDialog } from "./publication_dialogs";
import { StatusFilter } from "./status_filter";
import { UploadDialog } from "./upload_dialog";

const GRID_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-5";

type PublicationListProps = {
  ws: string;
  title: string;
  crumbs?: ReactNode;
  /** Leave out to list every publication in the workspace. */
  folderId?: string;
  canEdit: boolean;
  /** Shown between the header and the grid, e.g. subfolders. */
  children?: ReactNode;
};

/** Publications as a grid of covers, with status filter, search, upload and per-item actions. */
export function PublicationList({ ws, title, crumbs, folderId, canEdit, children }: PublicationListProps) {
  const [status, set_status] = useState<PublicationStatus | undefined>();
  const [search, set_search] = useState("");
  const term = useDebouncedValue(search.trim(), 250);
  const [upload_open, set_upload_open] = useState(false);
  const [dialog, set_dialog] = useState<OpenDialog>(null);

  const list = usePublications(ws, { folder: folderId, status, q: term || undefined });
  const change_status = useChangePublicationStatus(ws);
  const items = list.data?.items ?? [];
  const filtered = Boolean(status || term);
  const new_catalog_href = `/w/${ws}/catalogs/new${folderId ? `?folder=${folderId}` : ""}`;

  const upload_button = (
    <Button variant="primary" onClick={() => set_upload_open(true)}>
      <Plus size={16} strokeWidth={2.2} aria-hidden="true" /> Upload PDF
    </Button>
  );
  const catalog_link = (label: string) => (
    <Link href={new_catalog_href} className={button_class()}>
      <BookOpenText size={16} strokeWidth={1.9} aria-hidden="true" /> {label}
    </Link>
  );

  return (
    <StudioPage>
      <PageHeader
        crumbs={crumbs}
        title={title}
        actions={
          canEdit && (
            <>
              {catalog_link("Create catalog")}
              {upload_button}
            </>
          )
        }
      />

      {children}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-1">
        <StatusFilter value={status} counts={list.data?.counts} onChange={set_status} />
        <SearchInput placeholder="Search publications…" aria-label="Search publications" value={search} onChange={(event) => set_search(event.target.value)} />
      </div>

      <FormError error={list.error ?? change_status.error} />

      {list.isPending ? (
        <div aria-busy="true" className={GRID_CLASS}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[300px] rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 && filtered ? (
        <EmptyState title="Nothing matches">Try another status or search term.</EmptyState>
      ) : items.length === 0 ? (
        <EmptyState
          title={folderId ? "This folder is empty" : "No publications yet"}
          action={
            canEdit && (
              <div className="flex flex-wrap items-center gap-2.5">
                {upload_button}
                {catalog_link("Create from products")}
              </div>
            )
          }
        >
          Upload a PDF to turn it into a flipbook with clickable, shoppable hotspots.
        </EmptyState>
      ) : (
        <div className={GRID_CLASS}>
          {items.map((publication) => (
            <PublicationCard
              key={publication.id}
              ws={ws}
              publication={publication}
              canEdit={canEdit}
              onStatus={(next) => change_status.mutate({ id: publication.id, status: next })}
              onDialog={(kind) => set_dialog({ kind, publication })}
            />
          ))}
        </div>
      )}

      {canEdit && <UploadDialog ws={ws} open={upload_open} onClose={() => set_upload_open(false)} defaultFolderId={folderId ?? null} />}
      <PublicationDialogs ws={ws} dialog={dialog} onClose={() => set_dialog(null)} />
    </StudioPage>
  );
}
