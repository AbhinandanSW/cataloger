"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/Button/Button";
import {
  DEFAULT_DETECT,
  DetectOptionsFields,
} from "@/components/DetectOptionsFields/DetectOptionsFields";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { RadioCards } from "@/components/RadioCards/RadioCards";
import { useEditorStore } from "@/hooks/useEditorStore";
import { useDetectHotspots } from "@/hooks/usePublications";
import type { PublicationDetail } from "@/types/api";
import { spreadLabel, toSpreads } from "@/utils/geometry";
import styles from "../page.module.css";

/**
 * "Auto hotspots" dialog: queues a hotspots.detect job and reports what was added.
 */

/** "Auto hotspots": detect links, printed URLs and feed products and add them to the draft. */
export function AutoHotspots({
  pub,
  dirty,
}: {
  pub: PublicationDetail;
  dirty: boolean;
}) {
  const detect = useDetectHotspots(pub.id);
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState(DEFAULT_DETECT);
  const [scope, setScope] = useState<"all" | "spread">("all");
  const spread = useEditorStore((s) => s.spread);
  const spreadPages = toSpreads(pub.pageCount, pub.layout)[spread] ?? [];
  const nothingPicked = !opts.links && !opts.urls && !opts.products;
  const result = detect.data?.result;

  async function run() {
    const { pages } = await detect.mutateAsync({
      ...opts,
      ...(scope === "spread" ? { pages: spreadPages } : {}),
    });
    // Reload the draft with the new hotspots; stay on the same spread, start a fresh undo history.
    const keep = useEditorStore.getState().spread;
    useEditorStore.getState().load(pub.id, pages, pub.layout);
    useEditorStore.setState({ spread: keep });
    useEditorStore.temporal.getState().clear();
  }

  function close() {
    if (detect.isPending) return;
    setOpen(false);
    detect.reset();
  }

  const total = result
    ? result.added.links + result.added.urls + result.added.products + (result.added.annotations ?? 0)
    : 0;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        disabled={dirty}
        title={
          dirty
            ? "Wait for all changes to be saved"
            : "Find links and products on the pages and add hotspots"
        }
        onClick={() => setOpen(true)}
      >
        <Sparkles size={15} strokeWidth={1.9} aria-hidden="true" /> Auto hotspots
      </Button>
      <Modal
        open={open}
        title="Auto hotspots"
        onClose={close}
        width={520}
        footer={
          result ? (
            <Button variant="primary" onClick={close}>
              Done
            </Button>
          ) : (
            <>
              <Button onClick={close} disabled={detect.isPending}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={nothingPicked || detect.isPending}
                onClick={() => run().catch(() => {})}
              >
                {detect.isPending ? "Detecting…" : "Detect hotspots"}
              </Button>
            </>
          )
        }
      >
        {result ? (
          <div className={styles.detectResult} role="status">
            <b>
              {total === 0
                ? "Nothing new found"
                : `Added ${total} hotspot${total === 1 ? "" : "s"}`}
            </b>
            <ul>
              <li>{result.added.annotations ?? 0} from hotspot annotations in the PDF</li>
              <li>{result.added.products} product hotspots</li>
              <li>{result.added.links} from links in the PDF</li>
              <li>{result.added.urls} from printed web addresses and emails</li>
            </ul>
            <p className={styles.muted}>
              Scanned {result.pagesScanned} page
              {result.pagesScanned === 1 ? "" : "s"}
              {opts.products && ` against ${result.catalogSize} products`}.
              Changed {result.pagesChanged} page
              {result.pagesChanged === 1 ? "" : "s"}.
              {result.pagesSkipped > 0 &&
                ` ${result.pagesSkipped} page(s) were edited meanwhile and skipped.`}
              {result.pagesChanged > 0 &&
                " Review the new hotspots before publishing (Undo starts fresh)."}
            </p>
          </div>
        ) : (
          <>
            <p className={styles.muted}>
              Adds hotspots for what is printed on the pages. Your own hotspots
              are kept, and nothing is added twice.
            </p>
            <FormError error={detect.error} />
            <DetectOptionsFields
              value={opts}
              onChange={setOpts}
              disabled={detect.isPending}
            />
            <RadioCards
              legend="Pages"
              value={scope}
              onChange={setScope}
              disabled={detect.isPending}
              options={[
                {
                  value: "all",
                  label: "All pages",
                  description: `${pub.pageCount} pages`,
                },
                {
                  value: "spread",
                  label: "Current spread",
                  description: `Page ${spreadLabel(spreadPages)}`,
                },
              ]}
            />
          </>
        )}
      </Modal>
    </>
  );
}
