"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import { spread_label, to_spreads } from "@/common/geometry";
import { DEFAULT_DETECT, DetectOptionsFields } from "@/components/detect_options_fields";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { useEditorStore } from "@/stores/use_editor_store";
import { useDetectHotspots } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { Button, RadioCards } from "@/ui";

/**
 * The "Auto hotspots" button and its dialog. It asks the server to find links, printed web
 * addresses and feed products on the pages, adds them as hotspots and shows what was added.
 */
export function AutoHotspots({ pub, dirty }: { pub: PublicationDetail; dirty: boolean }) {
  const detect = useDetectHotspots(pub.id);
  const [open, set_open] = useState(false);
  const [options, set_options] = useState(DEFAULT_DETECT);
  const [scope, set_scope] = useState<"all" | "spread">("all");
  const spread = useEditorStore((state) => state.spread);
  const spread_pages = to_spreads(pub.pageCount, pub.layout)[spread] ?? [];
  const nothing_picked = !options.links && !options.urls && !options.products;
  const result = detect.data?.result;

  const run = async () => {
    const { pages } = await detect.mutateAsync({ ...options, ...(scope === "spread" ? { pages: spread_pages } : {}) });
    // Reload the draft with the new hotspots; stay on the same spread and start a fresh undo history.
    const keep = useEditorStore.getState().spread;
    useEditorStore.getState().load(pub.id, pages, pub.layout);
    useEditorStore.setState({ spread: keep });
    useEditorStore.temporal.getState().clear();
  };

  const close = () => {
    if (detect.isPending) return;
    set_open(false);
    detect.reset();
  };

  const total = result ? result.added.links + result.added.urls + result.added.products + (result.added.annotations ?? 0) : 0;

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        disabled={dirty}
        title={dirty ? "Wait for all changes to be saved" : "Find links and products on the pages and add hotspots"}
        onClick={() => set_open(true)}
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
              <Button variant="primary" disabled={nothing_picked || detect.isPending} onClick={() => run().catch(() => {})}>
                {detect.isPending ? "Detecting…" : "Detect hotspots"}
              </Button>
            </>
          )
        }
      >
        {result ? (
          <div className="flex flex-col gap-2" role="status">
            <b className="text-lg">{total === 0 ? "Nothing new found" : `Added ${total} hotspot${total === 1 ? "" : "s"}`}</b>
            <ul className="m-0 flex list-disc flex-col gap-0.5 pl-[18px] text-[13.5px]">
              <li>{result.added.annotations ?? 0} from hotspot annotations in the PDF</li>
              <li>{result.added.products} product hotspots</li>
              <li>{result.added.links} from links in the PDF</li>
              <li>{result.added.urls} from printed web addresses and emails</li>
            </ul>
            <p className="text-sm text-muted">
              Scanned {result.pagesScanned} page{result.pagesScanned === 1 ? "" : "s"}
              {options.products && ` against ${result.catalogSize} products`}. Changed {result.pagesChanged} page
              {result.pagesChanged === 1 ? "" : "s"}.
              {result.pagesSkipped > 0 && ` ${result.pagesSkipped} page(s) were edited meanwhile and skipped.`}
              {result.pagesChanged > 0 && " Review the new hotspots before publishing (Undo starts fresh)."}
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted">Adds hotspots for what is printed on the pages. Your own hotspots are kept, and nothing is added twice.</p>
            <FormError error={detect.error} />
            <DetectOptionsFields value={options} onChange={set_options} disabled={detect.isPending} />
            <RadioCards
              legend="Pages"
              value={scope}
              onChange={set_scope}
              disabled={detect.isPending}
              options={[
                { value: "all", label: "All pages", description: `${pub.pageCount} pages` },
                { value: "spread", label: "Current spread", description: `Page ${spread_label(spread_pages)}` },
              ]}
            />
          </>
        )}
      </Modal>
    </>
  );
}
