"use client";

import Link from "next/link";
import { StatusPill } from "@/components/status_pill";
import { useCopyToClipboard } from "@/hooks/use_copy_to_clipboard";
import { is_converting } from "@/hooks/queries/use_publications";
import { time_ago } from "@/common/format";
import type { PublicationSummary } from "@/types/api";
import { PUBLICATION_STATUSES, is_public_status, type PublicationStatus } from "@/types/enums";
import { Box, Menu, MenuItem, MenuLabel, MenuLink, MenuSeparator, ProgressBar } from "@/ui";
import { STATUS_HELP, STATUS_LABEL } from "./labels";

export type DialogKind = "rename" | "move" | "duplicate" | "delete";

type PublicationCardProps = {
  ws: string;
  publication: PublicationSummary;
  canEdit: boolean;
  onStatus: (status: PublicationStatus) => void;
  onDialog: (kind: DialogKind) => void;
};

/** A publication's cover, name and actions menu. */
export function PublicationCard({ ws, publication, canEdit, onStatus, onDialog }: PublicationCardProps) {
  const { copied, copy } = useCopyToClipboard();
  const converting = is_converting(publication);
  const failed = publication.processingStatus === "failed";
  const ready = publication.processingStatus === "ready";
  const edit_href = `/w/${ws}/p/${publication.id}/edit`;
  const view_href = `/v/${ws}/${publication.slug}`;
  const opens_editor = ready && canEdit;
  const progress = publication.pageCount ? publication.processingProgress / publication.pageCount : 0;

  /** Public statuses need the pages converted first. */
  const waits_for_pages = (status: PublicationStatus) => !ready && is_public_status(status);

  return (
    <Box as="article" padding="none" className="group flex min-w-0 flex-col transition-shadow hover:border-line-strong hover:shadow-md">
      <Link
        href={opens_editor ? edit_href : view_href}
        target={opens_editor ? undefined : "_blank"}
        aria-label={`${opens_editor ? "Edit" : "View"} ${publication.name}`}
        className="relative grid h-[220px] place-items-center overflow-hidden rounded-t-lg border-b border-line bg-surface-2 no-underline"
      >
        {publication.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by our own API, already resized
          <img
            src={publication.coverUrl}
            alt=""
            loading="lazy"
            className="max-h-[180px] max-w-[74%] object-contain bg-white shadow-[0_1px_2px_rgba(0,0,0,0.12),0_6px_16px_rgba(0,0,0,0.12)] transition-transform group-hover:-translate-y-[3px]"
          />
        ) : (
          <span aria-hidden="true" className="grid h-[134px] w-[100px] place-items-center rounded-[3px] border border-dashed border-line-strong bg-surface text-sm font-bold text-faint">
            {failed ? "!" : "PDF"}
          </span>
        )}

        <span className="absolute left-2.5 top-2.5">
          <StatusPill status={failed ? "failed" : converting ? "processing" : publication.status} />
        </span>

        {converting && (
          <span className="absolute inset-x-3 bottom-3 flex flex-col gap-[7px] rounded-md bg-surface px-[11px] py-[9px] text-xs font-medium text-ink shadow-md">
            {publication.pageCount ? `Converting ${publication.processingProgress} of ${publication.pageCount}` : "Waiting to convert…"}
            <ProgressBar value={progress} label="Converting" />
          </span>
        )}
      </Link>

      <div className="flex flex-col gap-1 px-4 pb-4 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 title={publication.name} className="truncate text-[14.5px]">
            {publication.name}
          </h3>

          <Menu label={`Actions for ${publication.name}`}>
            {(close) => (
              <>
                {opens_editor && <MenuLink href={edit_href}>Edit hotspots</MenuLink>}
                <MenuLink href={`/w/${ws}/p/${publication.id}`}>Overview &amp; share</MenuLink>
                {opens_editor && <MenuLink href={`/w/${ws}/p/${publication.id}/pages`}>Manage pages</MenuLink>}
                <MenuLink href={view_href} external>
                  {publication.status === "draft" ? "Preview" : "View"} ↗
                </MenuLink>
                <MenuItem onClick={() => copy(new URL(view_href, window.location.origin).toString())}>{copied ? "Link copied" : "Copy link"}</MenuItem>

                {canEdit && (
                  <>
                    <MenuSeparator />
                    <MenuLabel>Status</MenuLabel>
                    {PUBLICATION_STATUSES.map((status) => (
                      <MenuItem
                        key={status}
                        checked={publication.status === status}
                        disabled={publication.status === status || waits_for_pages(status)}
                        title={waits_for_pages(status) ? "Available when conversion is done" : STATUS_HELP[status]}
                        onClick={() => {
                          close();
                          onStatus(status);
                        }}
                      >
                        {STATUS_LABEL[status]}
                      </MenuItem>
                    ))}
                    <MenuSeparator />
                    <MenuItem onClick={() => (close(), onDialog("rename"))}>Rename…</MenuItem>
                    <MenuItem onClick={() => (close(), onDialog("move"))}>Move to folder…</MenuItem>
                    {ready && <MenuItem onClick={() => (close(), onDialog("duplicate"))}>Duplicate…</MenuItem>}
                    <MenuItem danger onClick={() => (close(), onDialog("delete"))}>
                      Delete…
                    </MenuItem>
                  </>
                )}
              </>
            )}
          </Menu>
        </div>

        <small className="text-xs text-muted">
          {publication.pageCount ? `${publication.pageCount} pages · ` : ""}
          Edited {time_ago(new Date(publication.updatedAt))}
        </small>
        {failed && publication.processingError && <p className="text-xs text-bad">{publication.processingError}</p>}
        {publication.hasUnpublishedChanges && publication.status !== "draft" && (
          <p className="self-start rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">Unpublished changes</p>
        )}
      </div>
    </Box>
  );
}
