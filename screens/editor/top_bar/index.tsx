"use client";

import { ArrowLeft, Eye, Redo2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useStore } from "zustand";
import { cn } from "@/common/cn";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { StatusPill } from "@/components/status_pill";
import { useEditorStore } from "@/stores/use_editor_store";
import { useChangePublicationStatus, usePublishPublication } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { Button, RadioCards, buttonClass } from "@/ui";
import { useHasUnsavedPages, type SaveState } from "../use_autosave";
import { AutoHotspots } from "./auto_hotspots";

const SAVE_LABEL: Record<SaveState, string> = {
  saved: "All changes saved",
  saving: "Saving…",
  pending: "Unsaved changes",
  invalid: "Finish the highlighted hotspots to save",
  error: "Could not save. Retrying…",
  conflict: "A page was changed elsewhere and was reloaded",
};

const HISTORY_BUTTON =
  "grid h-[30px] w-[34px] cursor-pointer place-items-center rounded-[9px] border-0 bg-transparent text-ink enabled:hover:bg-surface enabled:hover:shadow-sm disabled:cursor-default disabled:text-faint";

/**
 * The bar across the top of the editor: back link, publication name, save state, undo and redo,
 * auto hotspots, preview and publish.
 */
export function TopBar({ ws, pub, save_state }: { ws: string; pub: PublicationDetail; save_state: SaveState }) {
  const { undo, redo, pastStates, futureStates } = useStore(useEditorStore.temporal);
  const publish = usePublishPublication(ws);
  const change_status = useChangePublicationStatus(ws);
  const [publish_open, set_publish_open] = useState(false);
  const [publish_as, set_publish_as] = useState<"live" | "unlisted">("live");
  const [published, set_published] = useState<number | null>(null);
  const dirty = useHasUnsavedPages();
  const can_publish = !dirty && save_state !== "invalid" && save_state !== "saving";
  const is_public = pub.status === "live" || pub.status === "unlisted";
  const save_ok = save_state === "saved" && !dirty;
  const save_warn = !save_ok && save_state !== "saving";

  const do_publish = async (status?: "live" | "unlisted") => {
    const result = await publish.mutateAsync(pub.id);
    if (status) await change_status.mutateAsync({ id: pub.id, status });
    set_published(result.publishedVersion);
    set_publish_open(false);
  };

  return (
    <header className="relative z-4 grid h-[60px] flex-none grid-cols-[1fr_auto] items-center gap-3 border-b border-line bg-surface px-3.5 min-[901px]:grid-cols-[1fr_auto_1fr]">
      <div className="flex min-w-0 items-center gap-2.5">
        <Link
          href={`/w/${ws}/p/${pub.id}`}
          aria-label="Back to the publication"
          title="Back to the publication"
          className="grid size-9 flex-none place-items-center rounded-[10px] border border-line text-ink no-underline hover:border-line-strong hover:bg-surface-2"
        >
          <ArrowLeft size={18} strokeWidth={1.9} />
        </Link>
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="flex min-w-0 items-center gap-2">
            <b className="max-w-[300px] truncate text-[14.5px] font-semibold">{pub.name}</b>
            <StatusPill status={pub.status} />
          </span>
          <span role="status" className={cn("inline-flex items-center gap-1.5 text-xs whitespace-nowrap", save_warn ? "text-warn" : "text-muted")}>
            <i aria-hidden="true" className={cn("size-[7px] rounded-full", save_ok ? "bg-ok" : save_warn ? "bg-warn" : "bg-faint")} />
            {dirty && save_state === "saved" ? SAVE_LABEL.pending : SAVE_LABEL[save_state]}
          </span>
        </div>
      </div>

      <div className="hidden min-w-0 items-center gap-2.5 min-[901px]:flex">
        <div role="group" aria-label="History" className="flex gap-0.5 rounded-xl border border-line bg-surface-2 p-[3px]">
          <button type="button" className={HISTORY_BUTTON} onClick={() => undo()} disabled={pastStates.length === 0} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={17} strokeWidth={1.9} />
          </button>
          <button type="button" className={HISTORY_BUTTON} onClick={() => redo()} disabled={futureStates.length === 0} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 size={17} strokeWidth={1.9} />
          </button>
        </div>
      </div>

      <div className="flex min-w-0 items-center justify-end gap-2.5">
        <AutoHotspots pub={pub} dirty={dirty || save_state === "saving"} />
        <a className={buttonClass({ size: "sm" })} href={`/w/${ws}/p/${pub.id}/preview`} target="_blank" rel="noreferrer">
          <Eye size={16} strokeWidth={1.9} aria-hidden="true" /> Preview
        </a>
        {published != null && (
          <a className="text-xs text-ok" href={`/v/${ws}/${pub.slug}`} target="_blank" rel="noreferrer">
            Published v{published} ↗
          </a>
        )}
        <Button
          size="sm"
          variant="primary"
          disabled={!can_publish || publish.isPending}
          title={can_publish ? undefined : "Wait for all changes to be saved"}
          onClick={() => (is_public ? do_publish().catch(() => {}) : set_publish_open(true))}
        >
          {publish.isPending ? "Publishing…" : is_public ? (pub.hasUnpublishedChanges || dirty ? "Publish changes" : "Publish") : "Publish…"}
        </Button>
      </div>

      <Modal
        open={publish_open}
        title="Publish publication"
        onClose={() => set_publish_open(false)}
        footer={
          <>
            <Button onClick={() => set_publish_open(false)}>Cancel</Button>
            <Button variant="primary" disabled={publish.isPending} onClick={() => do_publish(publish_as).catch(() => {})}>
              {publish.isPending ? "Publishing…" : "Publish"}
            </Button>
          </>
        }
      >
        <FormError error={publish.error ?? change_status.error} />
        <p className="text-sm text-muted">Readers see a frozen copy. Keep editing afterwards and publish again to update it.</p>
        <RadioCards
          legend="Who can open it"
          value={publish_as}
          onChange={set_publish_as}
          disabled={publish.isPending}
          options={[
            { value: "live", label: "Live", badge: "Recommended", description: "Visible to everyone with the link and embeddable on your website" },
            { value: "unlisted", label: "Unlisted", description: "Only people you share the link with can open it" },
          ]}
        />
      </Modal>
      {publish.error && !publish_open && (
        <span className="absolute top-16 right-3.5 z-5 rounded-lg border border-bad bg-surface px-2.5 py-1.5 text-xs text-bad">{(publish.error as Error).message}</span>
      )}
    </header>
  );
}
