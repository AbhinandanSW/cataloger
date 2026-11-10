"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Button } from "@/components/Button/Button";
import { DEFAULT_DETECT, DetectOptionsFields } from "@/components/DetectOptionsFields/DetectOptionsFields";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { RadioCards } from "@/components/RadioCards/RadioCards";
import { TextField } from "@/components/TextField/TextField";
import { usePdfPages, useReorderPages } from "@/hooks/usePageManager";
import { isConverting, usePages, usePublication } from "@/hooks/usePublications";
import { useWorkspace } from "@/hooks/useWorkspace";
import { scrollParent, useGridWindow } from "@/hooks/useWindowing";
import type { EditorPage, PublicationDetail } from "@/types/api";
import { maxUploadBytes } from "@/types/enums";
import { ApiRequestError } from "@/utils/apiClient";
import { formatBytes } from "@/utils/format";
import { clickSelect, moveIds, sameOrder } from "@/utils/pageOrder";
import { publicationTabs } from "@/utils/publicationTabs";
import { hasEditRights } from "@/utils/roles";
import styles from "./page.module.css";

export default function PageManagerPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <PageManager />
    </Suspense>
  );
}

function PageManager() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const workspace = useWorkspace(ws);
  const pub = usePublication(id);
  const ready = pub.data?.processingStatus === "ready";
  const pages = usePages(id, !!pub.data);
  const base = `/w/${ws}/p/${id}`;

  // When a conversion (add pages / replace PDF) finishes, load the new pages.
  const wasBusy = useRef(false);
  const busy = !!pub.data && isConverting(pub.data);
  const refetchPages = pages.refetch;
  useEffect(() => {
    if (wasBusy.current && !busy) void refetchPages();
    wasBusy.current = busy;
  }, [busy, refetchPages]);

  if (pub.error instanceof ApiRequestError && pub.error.status === 404) {
    return (
      <div className={styles.page}>
        <EmptyState title="Publication not found" action={<Link href={`/w/${ws}`}>Back to publications</Link>}>
          It may have been deleted.
        </EmptyState>
      </div>
    );
  }
  const p = pub.data;
  if (!p) return <div className={styles.page} />;
  const canEdit = hasEditRights(workspace.data?.role);

  return (
    <div className={styles.page}>
      <title>{`${p.name} · Pages`}</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}`}>Publications</Link> /
          </>
        }
        title={p.name}
        description="Drag pages to reorder them. Ctrl/⌘-click or Shift-click to select several and move or delete them together."
        actions={
          <Link className={styles.secondaryLink} href={`${base}/edit`}>
            Open editor
          </Link>
        }
        tabs={publicationTabs(base, "pages")}
      />
      {busy && <ConvertingBanner pub={p} />}
      {p.processingError && ready && <FormError error={new Error(p.processingError)} />}
      {p.processingStatus === "failed" && <FormError error={new Error(p.processingError ?? "Conversion failed")} />}
      {pages.data ? (
        // Keyed by the server order: after saving or a conversion the board starts clean.
        <Board key={pages.data.map((x) => x.id).join()} ws={ws} pub={p} pages={pages.data} editable={canEdit && ready && !busy} />
      ) : (
        <p className={styles.muted}>Loading pages…</p>
      )}
    </div>
  );
}

function ConvertingBanner({ pub }: { pub: PublicationDetail }) {
  return (
    <div className={styles.banner} role="status">
      <b>Converting PDF pages…</b>
      <span>{pub.processingProgress} pages done. You can leave this page; changes appear when it is finished.</span>
      <i className={styles.bannerBar} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Board: the page grid with selection, drag and drop, and pending changes
// ---------------------------------------------------------------------------

type Dialog = { kind: "add"; after: number } | { kind: "replace" } | { kind: "save" } | null;

function Board({ ws, pub, pages, editable }: { ws: string; pub: PublicationDetail; pages: EditorPage[]; editable: boolean }) {
  const serverOrder = useMemo(() => pages.map((p) => p.id), [pages]);
  const byId = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);
  const originalNumber = useMemo(() => new Map(pages.map((p) => [p.id, p.pageNumber])), [pages]);

  const [order, setOrder] = useState(serverOrder);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Set<string> | null>(null);
  const [dropGap, setDropGap] = useState<number | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; id: string; count: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const suppressClick = useRef(false);
  const reorder = useReorderPages(ws, pub.id);

  const deleted = serverOrder.filter((id) => !order.includes(id));
  const dirty = !sameOrder(order, serverOrder);
  const showAdd = editable && !dirty;
  // Only the rows on screen are rendered; cards have a fixed height (see .card in the CSS).
  const win = useGridWindow(gridRef, order.length + (showAdd ? 1 : 0), { minColumn: 132, columnGap: 26, rowStride: CARD_STRIDE, padX: 40 });

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function onCardClick(e: MouseEvent, id: string) {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const next = clickSelect(order, selected, anchor, id, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey });
    setSelected(next.selected);
    setAnchor(next.anchor);
  }

  function removeSelected() {
    if (selected.size === 0 || selected.size >= order.length) return;
    setOrder(order.filter((id) => !selected.has(id)));
    setSelected(new Set());
  }

  function moveSelectedTo(gap: number) {
    if (selected.size) setOrder(moveIds(order, selected, gap));
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!editable) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setSelected(new Set(order));
    } else if (e.key === "Escape") {
      setSelected(new Set());
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      removeSelected();
    }
  }

  // ---- drag and drop (pointer events: mouse, pen and touch alike) ----
  // A press that moves more than a few pixels becomes a drag of the selection (or of the
  // pressed page when it is not selected). The gap under the pointer is the drop target.
  function onPointerDown(e: ReactPointerEvent, id: string) {
    if (!editable || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const scroller = scrollParent(gridRef.current);
    let moving: Set<string> | null = null;
    let gap: number | null = null;
    let lastY = startY;
    let frame = 0;

    const gapAt = (x: number, y: number): number | null => {
      const card = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-index]");
      if (card) {
        const i = Number(card.dataset.index);
        const r = card.getBoundingClientRect();
        return x < r.left + r.width / 2 ? i : i + 1;
      }
      const grid = gridRef.current?.getBoundingClientRect();
      if (grid && x >= grid.left && x <= grid.right && y >= grid.top && y <= grid.bottom) {
        // Empty space after the last card (end of the last row, or below it).
        const last = gridRef.current?.querySelector<HTMLElement>(`[data-index="${order.length - 1}"]`)?.getBoundingClientRect();
        if (last && (y > last.bottom || (y >= last.top && x > last.right))) return order.length;
      }
      return gap;
    };

    const autoScroll = () => {
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const bottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
      const target = scroller ?? document.scrollingElement;
      if (lastY < top + 70) target?.scrollBy(0, -14);
      else if (lastY > bottom - 70) target?.scrollBy(0, 14);
      frame = requestAnimationFrame(autoScroll);
    };

    const move = (ev: PointerEvent) => {
      if (!moving) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
        moving = selected.has(id) ? new Set(selected) : new Set([id]);
        if (!selected.has(id)) {
          setSelected(moving);
          setAnchor(id);
        }
        setDragging(moving);
        document.body.classList.add(styles.grabbing);
        frame = requestAnimationFrame(autoScroll);
      }
      ev.preventDefault();
      lastY = ev.clientY;
      gap = gapAt(ev.clientX, ev.clientY);
      setDropGap(gap);
      setGhost({ x: ev.clientX, y: ev.clientY, id: moving.has(id) ? id : [...moving][0], count: moving.size });
    };

    const end = (drop: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      cancelAnimationFrame(frame);
      document.body.classList.remove(styles.grabbing);
      if (moving) {
        // A click may follow this pointerup (same element) or not (dropped elsewhere): ignore
        // it if it comes, and forget about it right after either way.
        suppressClick.current = true;
        setTimeout(() => (suppressClick.current = false), 0);
        if (drop && gap != null) setOrder(moveIds(order, moving, gap));
      }
      setDragging(null);
      setDropGap(null);
      setGhost(null);
    };
    const up = () => end(true);
    const cancel = () => end(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  }

  async function save() {
    await reorder.mutateAsync(order);
    setDialog(null);
  }

  return (
    <>
      <div className={styles.toolbar}>
        <span className={styles.count}>
          {order.length} pages{selected.size > 0 && <b> · {selected.size} selected</b>}
        </span>
        {editable && (
          <>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(order))}>
              Select all
            </Button>
            {selected.size > 0 && (
              <>
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                  Clear
                </Button>
                <span className={styles.sep} />
                <Button size="sm" onClick={() => moveSelectedTo(0)} title="Move the selected pages to the start">
                  ⇤ To start
                </Button>
                <Button size="sm" onClick={() => moveSelectedTo(order.length)} title="Move the selected pages to the end">
                  To end ⇥
                </Button>
                <Button size="sm" variant="danger" onClick={removeSelected} disabled={selected.size >= order.length} title="Delete (Del)">
                  Delete {selected.size}
                </Button>
              </>
            )}
          </>
        )}
        <span className={styles.spacer} />
        {editable && !dirty && (
          <>
            <Button size="sm" onClick={() => setDialog({ kind: "replace" })}>
              Replace PDF
            </Button>
            <Button size="sm" variant="primary" onClick={() => setDialog({ kind: "add", after: order.length })}>
              + Add pages
            </Button>
          </>
        )}
        {dirty && (
          <>
            <span className={styles.unsaved}>Unsaved changes</span>
            <Button size="sm" onClick={() => (setOrder(serverOrder), setSelected(new Set()))} disabled={reorder.isPending}>
              Discard
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={reorder.isPending}
              onClick={() => (deleted.length ? setDialog({ kind: "save" }) : save().catch(() => {}))}
            >
              {reorder.isPending ? "Saving…" : "Save changes"}
            </Button>
          </>
        )}
      </div>
      {reorder.error && dialog?.kind !== "save" && <FormError error={reorder.error} />}

      <div
        className={styles.grid}
        role="listbox"
        aria-label="Pages"
        aria-multiselectable="true"
        ref={gridRef}
        tabIndex={0}
        style={{
          gridTemplateColumns: `repeat(${win.columns}, minmax(0, 1fr))`,
          paddingTop: GRID_PAD_Y + win.padTop,
          paddingBottom: GRID_PAD_Y + win.padBottom,
        }}
        onKeyDown={onKeyDown}
        onClick={(e) => e.target === e.currentTarget && setSelected(new Set())}
      >
        {order.slice(win.start, Math.min(win.end, order.length)).map((pid, j) => {
          const i = win.start + j;
          const page = byId.get(pid)!;
          const moved = originalNumber.get(pid) !== i + 1;
          const hotspots = page.overlays.items.length;
          return (
            <div
              key={pid}
              role="option"
              aria-selected={selected.has(pid)}
              aria-label={`Page ${i + 1}`}
              className={[
                styles.card,
                selected.has(pid) ? styles.selected : "",
                dragging?.has(pid) ? styles.dragging : "",
                dropGap === i ? styles.dropBefore : "",
                dropGap === i + 1 && i === order.length - 1 ? styles.dropAfter : "",
              ].join(" ")}
              data-index={i}
              data-editable={editable || undefined}
              onPointerDown={(e) => onPointerDown(e, pid)}
              onClick={(e) => editable && onCardClick(e, pid)}
            >
              <div className={styles.thumb}>
                {page.images && (
                  // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
                  <img src={page.images.thumb} alt="" draggable={false} loading="lazy" />
                )}
                {hotspots > 0 && (
                  <span className={styles.hotspots} title={`${hotspots} hotspot${hotspots === 1 ? "" : "s"}`}>
                    {hotspots}
                  </span>
                )}
                {selected.has(pid) && <span className={styles.check} aria-hidden="true">✓</span>}
              </div>
              <span className={styles.number}>
                {i + 1}
                {moved && <small title={`Was page ${originalNumber.get(pid)}`}> (was {originalNumber.get(pid)})</small>}
              </span>
              {editable && !dirty && (
                <button
                  type="button"
                  className={styles.insert}
                  title={i === 0 ? "Add pages at the start" : `Add pages after page ${i}`}
                  aria-label={i === 0 ? "Add pages at the start" : `Add pages after page ${i}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDialog({ kind: "add", after: i });
                  }}
                >
                  +
                </button>
              )}
            </div>
          );
        })}
        {showAdd && win.end > order.length && (
          <button
            type="button"
            className={styles.addCard}
            onClick={() => setDialog({ kind: "add", after: order.length })}
          >
            <span>+</span>
            Add pages
          </button>
        )}
      </div>
      {editable && (
        <p className={styles.hint}>
          Tip: hover between two pages and click <b>+</b> to add pages there. Hotspots, page jumps and the table of contents move with their pages.
        </p>
      )}
      {ghost && (
        <div className={styles.ghost} style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">
          {byId.get(ghost.id)?.images && (
            // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
            <img src={byId.get(ghost.id)!.images!.thumb} alt="" />
          )}
          {ghost.count > 1 && <b>{ghost.count}</b>}
        </div>
      )}

      {dialog?.kind === "add" && <PdfDialog key="add" ws={ws} pub={pub} mode="insert" after={dialog.after} onClose={() => setDialog(null)} />}
      {dialog?.kind === "replace" && <PdfDialog key="replace" ws={ws} pub={pub} mode="replace" after={0} onClose={() => setDialog(null)} />}
      <Modal
        open={dialog?.kind === "save"}
        title={`Delete ${deleted.length} page${deleted.length === 1 ? "" : "s"}?`}
        onClose={() => !reorder.isPending && setDialog(null)}
        footer={
          <>
            <Button onClick={() => setDialog(null)} disabled={reorder.isPending}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => save().catch(() => {})} disabled={reorder.isPending}>
              {reorder.isPending ? "Saving…" : "Delete and save"}
            </Button>
          </>
        }
      >
        <FormError error={reorder.error} />
        <p className={styles.muted}>
          Pages {deleted.map((d) => originalNumber.get(d)).join(", ")} and their hotspots are removed from the draft. Page jumps and contents entries
          that pointed to them move to the nearest remaining page. Readers keep the published version until you publish again.
        </p>
      </Modal>
    </>
  );
}

/** Card height + row gap, and the grid's vertical padding (keep in sync with page.module.css). */
const CARD_STRIDE = 214 + 22;
const GRID_PAD_Y = 18;

// ---------------------------------------------------------------------------
// Add pages / Replace PDF
// ---------------------------------------------------------------------------

const MAX_BYTES = maxUploadBytes("application/pdf");

function PdfDialog({
  ws,
  pub,
  mode,
  after: initialAfter,
  onClose,
}: {
  ws: string;
  pub: PublicationDetail;
  mode: "insert" | "replace";
  after: number;
  onClose: () => void;
}) {
  const action = usePdfPages(ws, pub.id);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [where, setWhere] = useState<"start" | "end" | "after">(initialAfter === 0 ? "start" : initialAfter >= pub.pageCount ? "end" : "after");
  const [afterPage, setAfterPage] = useState(String(Math.max(1, Math.min(initialAfter, pub.pageCount))));
  const [detect, setDetect] = useState(DEFAULT_DETECT);
  const busy = action.isPending;

  const afterNumber = where === "start" ? 0 : where === "end" ? pub.pageCount : Number(afterPage);
  const afterValid = Number.isInteger(afterNumber) && afterNumber >= 0 && afterNumber <= pub.pageCount;

  function pick(f: File | undefined) {
    setFileError(null);
    if (!f) return;
    if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) return setFileError("Choose a PDF file.");
    if (f.size > MAX_BYTES) return setFileError(`This PDF is ${formatBytes(f.size)}. The limit is ${formatBytes(MAX_BYTES)}.`);
    setFile(f);
  }

  async function submit() {
    if (!file) return;
    await action.mutateAsync({ file, mode, after: afterNumber, autoHotspots: detect });
    onClose();
  }

  return (
    <Modal
      open
      title={mode === "insert" ? "Add pages" : "Replace PDF"}
      onClose={() => !busy && onClose()}
      width={540}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!file || busy || (mode === "insert" && !afterValid)} onClick={() => submit().catch(() => {})}>
            {busy ? (action.progress < 1 ? `Uploading ${Math.round(action.progress * 100)}%` : "Starting…") : mode === "insert" ? "Add pages" : "Replace PDF"}
          </Button>
        </>
      }
    >
      {mode === "replace" && (
        <p className={styles.muted}>
          The new PDF&apos;s pages replace the current ones. Hotspots stay on the same page numbers; pages beyond the new page count are removed.
          The address stays the same, and readers keep the published version until you publish again.
        </p>
      )}
      <div className={styles.filePick}>
        {file ? (
          <span>
            <b>{file.name}</b> · {formatBytes(file.size)}
          </span>
        ) : (
          <span className={styles.muted}>{mode === "insert" ? "Every page of the PDF is added." : "Choose the new PDF."}</span>
        )}
        <Button size="sm" onClick={() => inputRef.current?.click()} disabled={busy}>
          {file ? "Change" : "Choose PDF"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {fileError && <FormError error={new Error(fileError)} />}
      {busy && (
        <div className={styles.progress} role="progressbar" aria-valuenow={Math.round(action.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${Math.round(action.progress * 100)}%` }} />
        </div>
      )}
      <FormError error={action.error} />

      {mode === "insert" && (
        <>
          <RadioCards
            legend="Where"
            value={where}
            onChange={setWhere}
            disabled={busy}
            options={[
              { value: "start", label: "At the start", description: "Before page 1" },
              { value: "after", label: "After a page", description: "Pick the page below" },
              { value: "end", label: "At the end", description: `After page ${pub.pageCount}` },
            ]}
          />
          {where === "after" && (
            <TextField
              label="After page"
              type="number"
              min={1}
              max={pub.pageCount}
              value={afterPage}
              onChange={(e) => setAfterPage(e.target.value)}
              disabled={busy}
              error={afterValid ? undefined : `Enter a page from 1 to ${pub.pageCount}`}
            />
          )}
        </>
      )}
      <div className={styles.detect}>
        <h3>{mode === "insert" ? "Hotspots for the new pages" : "Hotspots for pages that have none"}</h3>
        <DetectOptionsFields value={detect} onChange={setDetect} disabled={busy} />
      </div>
    </Modal>
  );
}
