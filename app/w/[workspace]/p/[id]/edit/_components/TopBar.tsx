"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "zustand";
import { ArrowLeft, Eye, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { RadioCards } from "@/components/RadioCards/RadioCards";
import { StatusPill } from "@/components/StatusPill/StatusPill";
import { useEditorStore } from "@/hooks/useEditorStore";
import {
  useChangePublicationStatus,
  usePublishPublication,
} from "@/hooks/usePublications";
import type { PublicationDetail } from "@/types/api";
import styles from "../page.module.css";
import { AutoHotspots } from "./AutoHotspots";
import type { SaveState } from "./useAutosave";

/**
 * Editor top bar: back link, publication name, save state, auto hotspots, preview and publish.
 */

const SAVE_LABEL: Record<SaveState, string> = {
  saved: "All changes saved",
  saving: "Saving…",
  pending: "Unsaved changes",
  invalid: "Finish the highlighted hotspots to save",
  error: "Could not save. Retrying…",
  conflict: "A page was changed elsewhere and was reloaded",
};

export function TopBar({
  ws,
  pub,
  saveState,
}: {
  ws: string;
  pub: PublicationDetail;
  saveState: SaveState;
}) {
  const { undo, redo, pastStates, futureStates } = useStore(
    useEditorStore.temporal,
  );
  const publish = usePublishPublication(ws);
  const changeStatus = useChangePublicationStatus(ws);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishAs, setPublishAs] = useState<"live" | "unlisted">("live");
  const [published, setPublished] = useState<number | null>(null);
  const dirty = useEditorStore((s) =>
    Object.keys(s.overlays).some((p) => s.overlays[+p] !== s.saved[+p]),
  );
  const canPublish =
    !dirty && saveState !== "invalid" && saveState !== "saving";
  const isPublic = pub.status === "live" || pub.status === "unlisted";

  async function doPublish(status?: "live" | "unlisted") {
    const res = await publish.mutateAsync(pub.id);
    if (status) await changeStatus.mutateAsync({ id: pub.id, status });
    setPublished(res.publishedVersion);
    setPublishOpen(false);
  }

  return (
    <header className={styles.top}>
      <div className={styles.topLeft}>
        <Link href={`/w/${ws}/p/${pub.id}`} className={styles.back} aria-label="Back to the publication" title="Back to the publication">
          <ArrowLeft size={18} strokeWidth={1.9} />
        </Link>
        <div className={styles.titleBlock}>
          <span className={styles.titleRow}>
            <b className={styles.title}>{pub.name}</b>
            <StatusPill status={pub.status} />
          </span>
          <span
            className={`${styles.save} ${saveState === "saved" && !dirty ? styles.ok : saveState === "saving" ? "" : styles.warn}`}
            role="status"
          >
            <i className={styles.saveDot} aria-hidden="true" />
            {dirty && saveState === "saved" ? SAVE_LABEL.pending : SAVE_LABEL[saveState]}
          </span>
        </div>
      </div>
      <div className={styles.topCenter}>
        <div className={styles.iconGroup} role="group" aria-label="History">
          <button type="button" onClick={() => undo()} disabled={pastStates.length === 0} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={17} strokeWidth={1.9} />
          </button>
          <button type="button" onClick={() => redo()} disabled={futureStates.length === 0} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 size={17} strokeWidth={1.9} />
          </button>
        </div>
      </div>
      <div className={styles.topRight}>
        <AutoHotspots pub={pub} dirty={dirty || saveState === "saving"} />
        <a className={styles.linkBtn} href={`/w/${ws}/p/${pub.id}/preview`} target="_blank" rel="noreferrer">
          <Eye size={16} strokeWidth={1.9} aria-hidden="true" /> Preview
        </a>
        {published != null && (
          <a
            className={styles.publishedNote}
            href={`/v/${ws}/${pub.slug}`}
            target="_blank"
            rel="noreferrer"
          >
            Published v{published} ↗
          </a>
        )}
        <Button
          size="sm"
          variant="primary"
          disabled={!canPublish || publish.isPending}
          title={canPublish ? undefined : "Wait for all changes to be saved"}
          onClick={() =>
            isPublic ? doPublish().catch(() => {}) : setPublishOpen(true)
          }
        >
          {publish.isPending
            ? "Publishing…"
            : isPublic
              ? pub.hasUnpublishedChanges || dirty
                ? "Publish changes"
                : "Publish"
              : "Publish…"}
        </Button>
      </div>

      <Modal
        open={publishOpen}
        title="Publish publication"
        onClose={() => setPublishOpen(false)}
        footer={
          <>
            <Button onClick={() => setPublishOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={publish.isPending}
              onClick={() => doPublish(publishAs).catch(() => {})}
            >
              {publish.isPending ? "Publishing…" : "Publish"}
            </Button>
          </>
        }
      >
        <FormError error={publish.error ?? changeStatus.error} />
        <p className={styles.muted}>
          Readers see a frozen copy. Keep editing afterwards and publish again
          to update it.
        </p>
        <RadioCards
          legend="Who can open it"
          value={publishAs}
          onChange={setPublishAs}
          disabled={publish.isPending}
          options={[
            {
              value: "live",
              label: "Live",
              badge: "Recommended",
              description:
                "Visible to everyone with the link and embeddable on your website",
            },
            {
              value: "unlisted",
              label: "Unlisted",
              description: "Only people you share the link with can open it",
            },
          ]}
        />
      </Modal>
      {publish.error && !publishOpen && (
        <span className={styles.topError}>
          {(publish.error as Error).message}
        </span>
      )}
    </header>
  );
}
