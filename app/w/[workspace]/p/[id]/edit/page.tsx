"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useStore } from "zustand";
import { Button } from "@/components/Button/Button";
import { DEFAULT_DETECT, DetectOptionsFields } from "@/components/DetectOptionsFields/DetectOptionsFields";
import { MediaPicker } from "@/components/MediaLibrary/MediaLibrary";
import { useAssets } from "@/hooks/useAssets";
import { useHorizontalWindow } from "@/hooks/useWindowing";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { Select } from "@/components/Select/Select";
import { RadioCards } from "@/components/RadioCards/RadioCards";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useProducts } from "@/hooks/useFeeds";
import { formatPrice } from "@/utils/format";
import { StatusPill } from "@/components/StatusPill/StatusPill";
import { useEditorStore, type Tool } from "@/hooks/useEditorStore";
import { useWorkspace } from "@/hooks/useWorkspace";
import { can } from "@/utils/roles";
import {
  saveOverlays,
  useChangePublicationStatus,
  useDetectHotspots,
  usePages,
  usePublication,
  usePublishPublication,
} from "@/hooks/usePublications";
import type { ProductCard, PublicationDetail } from "@/types/api";
import type { Hotspot, HotspotAction, PageOverlays, RectShape } from "@/types/overlay";
import { apiFetch, ApiRequestError } from "@/utils/apiClient";
import { clamp01, normalizeRect, rectFromPoints, spreadLabel, toSpreads } from "@/utils/geometry";
import { ACTION_LABELS, hotspotIssue } from "@/utils/hotspots";
import styles from "./page.module.css";

export default function EditPublicationPage() {
  return (
    <Suspense fallback={<div className={styles.center}>Loading editor…</div>}>
      <Editor />
    </Suspense>
  );
}

// ---------------------------------------------------------------------------
// Editor root: loading, autosave, keyboard shortcuts
// ---------------------------------------------------------------------------

type SaveState = "saved" | "saving" | "pending" | "invalid" | "error" | "conflict";

function Editor() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const pub = usePublication(id);
  const workspace = useWorkspace(ws);
  const ready = pub.data?.processingStatus === "ready";
  const pagesQuery = usePages(id, ready);
  const loadedFor = useEditorStore((s) => s.publicationId);

  useEffect(() => {
    if (pagesQuery.data && loadedFor !== id) useEditorStore.getState().load(id, pagesQuery.data, pub.data!.layout);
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
        <p className={styles.muted}>Your role in this workspace is {workspace.data.role}. Ask an admin for editor access to change hotspots.</p>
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
              {p.pageCount ? `${p.processingProgress} of ${p.pageCount} pages done` : "Waiting for the converter"}
            </p>
            <div className={styles.progress}>
              <i style={{ width: `${p.pageCount ? (p.processingProgress / p.pageCount) * 100 : 5}%` }} />
            </div>
          </>
        )}
        <Link href={`/w/${ws}`}>Back to publications</Link>
      </div>
    );
  }

  if (loadedFor !== id) return <div className={styles.center}>Loading pages…</div>;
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
        <Properties pageCount={pub.pageCount} />
      </div>
    </div>
  );
}

/** Saves dirty pages every second; blocks pages with incomplete hotspots; handles 409. */
function useAutosave(publicationId: string, pageCount: number): SaveState {
  const [state, setState] = useState<SaveState>("saved");
  const inFlight = useRef(new Set<number>());

  const flush = useCallback(async () => {
    const s = useEditorStore.getState();
    const dirty = Object.keys(s.overlays)
      .map(Number)
      .filter((p) => s.overlays[p] !== s.saved[p]);
    if (dirty.length === 0) {
      if (inFlight.current.size === 0) setState((prev) => (prev === "conflict" || prev === "error" ? prev : "saved"));
      return;
    }

    let blocked = false;
    for (const page of dirty) {
      if (inFlight.current.has(page)) continue;
      const overlays: PageOverlays = s.overlays[page];
      if (overlays.items.some((h) => hotspotIssue(h, pageCount))) {
        blocked = true;
        continue;
      }
      inFlight.current.add(page);
      setState("saving");
      try {
        const res = await saveOverlays(publicationId, page, s.versions[page] ?? 0, overlays);
        useEditorStore.getState().markSaved(page, overlays, res.overlaysVersion);
        setState("saved");
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 409) {
          const d = err.details as { overlays: PageOverlays; version: number } | undefined;
          if (d) useEditorStore.getState().replaceFromServer(page, d.overlays, d.version);
          setState("conflict");
        } else {
          setState("error");
        }
      } finally {
        inFlight.current.delete(page);
      }
    }
    if (blocked && inFlight.current.size === 0) setState("invalid");
  }, [publicationId, pageCount]);

  useEffect(() => {
    const t = setInterval(() => void flush(), 1000);
    return () => clearInterval(t);
  }, [flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      const s = useEditorStore.getState();
      if (Object.keys(s.overlays).some((p) => s.overlays[+p] !== s.saved[+p])) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return state;
}

const TOOL_KEYS: Record<string, Tool> = { v: "select", l: "link", j: "page", p: "product", i: "image", s: "slideshow", m: "video", x: "external", c: "custom" };

function useEditorShortcuts(pageCount: number) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]")) {
        if (e.key === "Escape") t.blur(); // leave the field so shortcuts work again
        return;
      }
      const s = useEditorStore.getState();
      const temporal = useEditorStore.temporal.getState();
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) temporal.redo();
        else temporal.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        temporal.redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "d" && s.selected) {
        e.preventDefault();
        s.duplicateHotspot(s.selected.page, s.selected.id);
        return;
      }
      if (mod) return;

      if ((e.key === "Delete" || e.key === "Backspace") && s.selected) {
        e.preventDefault();
        s.removeHotspot(s.selected.page, s.selected.id);
      } else if (e.key === "Escape") {
        s.select(null);
        s.setTool("select");
      } else if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        if (s.selected) nudge(s, e.shiftKey ? 0.01 : 0.002, 0);
        else s.setSpread(Math.min(s.spread + 1, spreadCount(pageCount) - 1));
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        if (s.selected) nudge(s, -(e.shiftKey ? 0.01 : 0.002), 0);
        else s.setSpread(Math.max(s.spread - 1, 0));
      } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && s.selected) {
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.002;
        nudge(s, 0, e.key === "ArrowUp" ? -step : step);
      } else if (TOOL_KEYS[e.key.toLowerCase()]) {
        s.setTool(TOOL_KEYS[e.key.toLowerCase()]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pageCount]);
}

function spreadCount(pageCount: number) {
  return toSpreads(pageCount, useEditorStore.getState().layout).length;
}

function nudge(s: ReturnType<typeof useEditorStore.getState>, dx: number, dy: number) {
  if (!s.selected) return;
  const h = s.overlays[s.selected.page]?.items.find((i) => i.id === s.selected!.id);
  if (!h || h.shape.kind !== "rect") return;
  s.updateHotspot(s.selected.page, h.id, {
    shape: normalizeRect({ ...h.shape, x: h.shape.x + dx, y: h.shape.y + dy }),
  });
}

// ---------------------------------------------------------------------------
// Top bar
// ---------------------------------------------------------------------------

const SAVE_LABEL: Record<SaveState, string> = {
  saved: "All changes saved",
  saving: "Saving…",
  pending: "Unsaved changes",
  invalid: "Finish the highlighted hotspots to save",
  error: "Could not save. Retrying…",
  conflict: "A page was changed elsewhere and was reloaded",
};

function TopBar({ ws, pub, saveState }: { ws: string; pub: PublicationDetail; saveState: SaveState }) {
  const { undo, redo, pastStates, futureStates } = useStore(useEditorStore.temporal);
  const publish = usePublishPublication(ws);
  const changeStatus = useChangePublicationStatus(ws);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishAs, setPublishAs] = useState<"live" | "unlisted">("live");
  const [published, setPublished] = useState<number | null>(null);
  const dirty = useEditorStore((s) => Object.keys(s.overlays).some((p) => s.overlays[+p] !== s.saved[+p]));
  const canPublish = !dirty && saveState !== "invalid" && saveState !== "saving";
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
        <Link href={`/w/${ws}`} className={styles.back} aria-label="Back to publications">
          ←
        </Link>
        <b className={styles.title}>{pub.name}</b>
        <StatusPill status={pub.status} />
        <span
          className={`${styles.save} ${saveState === "saved" ? styles.ok : saveState === "saving" ? "" : styles.warn}`}
          role="status"
        >
          {dirty && saveState === "saved" ? SAVE_LABEL.pending : SAVE_LABEL[saveState]}
        </span>
      </div>
      <div className={styles.topRight}>
        <Button size="sm" variant="ghost" onClick={() => undo()} disabled={pastStates.length === 0} title="Undo (Ctrl+Z)">
          ↶ Undo
        </Button>
        <Button size="sm" variant="ghost" onClick={() => redo()} disabled={futureStates.length === 0} title="Redo (Ctrl+Shift+Z)">
          ↷ Redo
        </Button>
        <AutoHotspots pub={pub} dirty={dirty || saveState === "saving"} />
        <a className={styles.linkBtn} href={`/w/${ws}/p/${pub.id}/preview`} target="_blank" rel="noreferrer">
          Preview ↗
        </a>
        {published != null && (
          <a className={styles.publishedNote} href={`/v/${ws}/${pub.slug}`} target="_blank" rel="noreferrer">
            Published v{published} ↗
          </a>
        )}
        <Button
          size="sm"
          variant="primary"
          disabled={!canPublish || publish.isPending}
          title={canPublish ? undefined : "Wait for all changes to be saved"}
          onClick={() => (isPublic ? doPublish().catch(() => {}) : setPublishOpen(true))}
        >
          {publish.isPending ? "Publishing…" : isPublic ? (pub.hasUnpublishedChanges || dirty ? "Publish changes" : "Publish") : "Publish…"}
        </Button>
      </div>

      <Modal
        open={publishOpen}
        title="Publish publication"
        onClose={() => setPublishOpen(false)}
        footer={
          <>
            <Button onClick={() => setPublishOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={publish.isPending} onClick={() => doPublish(publishAs).catch(() => {})}>
              {publish.isPending ? "Publishing…" : "Publish"}
            </Button>
          </>
        }
      >
        <FormError error={publish.error ?? changeStatus.error} />
        <p className={styles.muted}>Readers see a frozen copy. Keep editing afterwards and publish again to update it.</p>
        <RadioCards
          legend="Who can open it"
          value={publishAs}
          onChange={setPublishAs}
          disabled={publish.isPending}
          options={[
            { value: "live", label: "Live", badge: "Recommended", description: "Visible to everyone with the link and embeddable on your website" },
            { value: "unlisted", label: "Unlisted", description: "Only people you share the link with can open it" },
          ]}
        />
      </Modal>
      {publish.error && !publishOpen && <span className={styles.topError}>{(publish.error as Error).message}</span>}
    </header>
  );
}

/** "Auto hotspots": detect links, printed URLs and feed products and add them to the draft. */
function AutoHotspots({ pub, dirty }: { pub: PublicationDetail; dirty: boolean }) {
  const detect = useDetectHotspots(pub.id);
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState(DEFAULT_DETECT);
  const [scope, setScope] = useState<"all" | "spread">("all");
  const spread = useEditorStore((s) => s.spread);
  const spreadPages = toSpreads(pub.pageCount, pub.layout)[spread] ?? [];
  const nothingPicked = !opts.links && !opts.urls && !opts.products;
  const result = detect.data?.result;

  async function run() {
    const { pages } = await detect.mutateAsync({ ...opts, ...(scope === "spread" ? { pages: spreadPages } : {}) });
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

  const total = result ? result.added.links + result.added.urls + result.added.products : 0;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        disabled={dirty}
        title={dirty ? "Wait for all changes to be saved" : "Find links and products on the pages and add hotspots"}
        onClick={() => setOpen(true)}
      >
        ✦ Auto hotspots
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
              <Button variant="primary" disabled={nothingPicked || detect.isPending} onClick={() => run().catch(() => {})}>
                {detect.isPending ? "Detecting…" : "Detect hotspots"}
              </Button>
            </>
          )
        }
      >
        {result ? (
          <div className={styles.detectResult} role="status">
            <b>{total === 0 ? "Nothing new found" : `Added ${total} hotspot${total === 1 ? "" : "s"}`}</b>
            <ul>
              <li>{result.added.products} product hotspots</li>
              <li>{result.added.links} from links in the PDF</li>
              <li>{result.added.urls} from printed web addresses and emails</li>
            </ul>
            <p className={styles.muted}>
              Scanned {result.pagesScanned} page{result.pagesScanned === 1 ? "" : "s"}
              {opts.products && ` against ${result.catalogSize} products`}. Changed {result.pagesChanged} page{result.pagesChanged === 1 ? "" : "s"}.
              {result.pagesSkipped > 0 && ` ${result.pagesSkipped} page(s) were edited meanwhile and skipped.`}
              {result.pagesChanged > 0 && " Review the new hotspots before publishing (Undo starts fresh)."}
            </p>
          </div>
        ) : (
          <>
            <p className={styles.muted}>
              Adds hotspots for what is printed on the pages. Your own hotspots are kept, and nothing is added twice.
            </p>
            <FormError error={detect.error} />
            <DetectOptionsFields value={opts} onChange={setOpts} disabled={detect.isPending} />
            <RadioCards
              legend="Pages"
              value={scope}
              onChange={setScope}
              disabled={detect.isPending}
              options={[
                { value: "all", label: "All pages", description: `${pub.pageCount} pages` },
                { value: "spread", label: "Current spread", description: `Page ${spreadLabel(spreadPages)}` },
              ]}
            />
          </>
        )}
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

const TOOLS: { tool: Tool; label: string; key: string; disabled?: string; icon: string }[] = [
  { tool: "select", label: "Select", key: "V", icon: "M5 3l14 8-6 2-2 6z" },
  { tool: "product", label: "Product", key: "P", icon: "M6 6h15l-2 9H8zM9 20h.01M18 20h.01" },
  { tool: "link", label: "Link", key: "L", icon: "M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" },
  { tool: "page", label: "Page jump", key: "J", icon: "M4 4h10v16H4zM14 12h7M18 9l3 3-3 3" },
  { tool: "video", label: "Video", key: "M", icon: "M3 5h18v14H3zM10 9l5 3-5 3z" },
  { tool: "external", label: "External", key: "X", icon: "M3 4h18v16H3zM3 9h18" },
  { tool: "custom", label: "Custom", key: "C", icon: "M8 7l-5 5 5 5M16 7l5 5-5 5" },
  { tool: "image", label: "Image", key: "I", icon: "M3 4h18v16H3zM21 16l-5-5-9 9" },
  { tool: "slideshow", label: "Slideshow", key: "S", icon: "M2 7h4v10H2zM8 5h8v14H8zM18 7h4v10h-4" },
];

function ToolRail() {
  const tool = useEditorStore((s) => s.tool);
  const setTool = useEditorStore((s) => s.setTool);
  return (
    <nav className={styles.tools} aria-label="Hotspot tools">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          className={`${styles.tool} ${tool === t.tool ? styles.toolOn : ""}`}
          aria-pressed={tool === t.tool}
          disabled={!!t.disabled}
          title={t.disabled ?? `${t.label}${t.key ? ` (${t.key})` : ""}${t.tool !== "select" ? " — then drag on the page" : ""}`}
          onClick={() => setTool(t.tool)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={t.icon} />
          </svg>
          <span>{t.label}</span>
          {t.key && <kbd>{t.key}</kbd>}
        </button>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Stage: the current spread with its hotspots
// ---------------------------------------------------------------------------

function Stage({ layout }: { layout: "booklet" | "single" }) {
  const pages = useEditorStore((s) => s.pages);
  const spreadIndex = useEditorStore((s) => s.spread);
  const tool = useEditorStore((s) => s.tool);
  const spreads = useMemo(() => toSpreads(pages.length, layout), [pages.length, layout]);
  const spread = spreads[Math.min(spreadIndex, spreads.length - 1)] ?? [];
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const metas = spread.map((n) => pages[n - 1]).filter(Boolean);
  const totalAspect = metas.reduce((sum, p) => sum + p.width / p.height, 0) || 1;
  const pad = 48;
  const height = Math.max(100, Math.min(box.h - pad, (box.w - pad) / totalAspect));

  return (
    <div
      ref={ref}
      className={`${styles.stage} ${tool !== "select" ? styles.drawing : ""}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) useEditorStore.getState().select(null);
      }}
    >
      {tool !== "select" && (
        <div className={styles.hint} role="status">
          Drag on the page to draw a {ACTION_LABELS[tool].toLowerCase()} hotspot · Esc to cancel
        </div>
      )}
      <div className={styles.spread}>
        {metas.map((p) => (
          <PageCanvas key={p.pageNumber} pageNumber={p.pageNumber} height={height} width={(height * p.width) / p.height} />
        ))}
      </div>
    </div>
  );
}

type Gesture =
  | { kind: "draw"; startX: number; startY: number }
  | { kind: "move"; id: string; startX: number; startY: number; orig: RectShape }
  | { kind: "resize"; id: string; corner: "tl" | "tr" | "bl" | "br"; orig: RectShape };

function PageCanvas({ pageNumber, width, height }: { pageNumber: number; width: number; height: number }) {
  const page = useEditorStore((s) => s.pages[pageNumber - 1]);
  const overlays = useEditorStore((s) => s.overlays[pageNumber]);
  const selected = useEditorStore((s) => s.selected);
  const tool = useEditorStore((s) => s.tool);
  const pageCount = useEditorStore((s) => s.pages.length);
  const ref = useRef<HTMLDivElement>(null);
  // Thumbnails for image and slideshow hotspots shown on the page (one shared query).
  const { workspace: ws } = useParams<{ workspace: string }>();
  const images = useAssets(ws, { kind: "image" });
  const thumbOf = (h: Hotspot): string | null => {
    const id = h.action.type === "image" && h.action.display !== "click" ? h.action.assetId : h.action.type === "slideshow" ? h.action.assetIds[0] : null;
    return (id && images.data?.find((x) => x.id === id)?.thumbUrl) || null;
  };
  const gesture = useRef<Gesture | null>(null);
  const [preview, setPreviewState] = useState<{ id: string | null; shape: RectShape } | null>(null);
  // Mirrors preview synchronously so pointer-up never reads a stale render (fast clicks/drags).
  const previewRef = useRef<{ id: string | null; shape: RectShape } | null>(null);
  const setPreview = (v: { id: string | null; shape: RectShape } | null) => {
    previewRef.current = v;
    setPreviewState(v);
  };

  const point = (e: ReactPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) };
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const p = point(e);
    const target = e.target as HTMLElement;
    const hotspotEl = target.closest<HTMLElement>("[data-hotspot]");
    const handle = target.dataset.handle as "tl" | "tr" | "bl" | "br" | undefined;
    const s = useEditorStore.getState();

    if (tool !== "select") {
      gesture.current = { kind: "draw", startX: p.x, startY: p.y };
      setPreview({ id: null, shape: { kind: "rect", x: p.x, y: p.y, w: 0, h: 0 } });
    } else if (hotspotEl) {
      const id = hotspotEl.dataset.hotspot!;
      const h = overlays?.items.find((i) => i.id === id);
      if (!h || h.shape.kind !== "rect") return;
      s.select({ page: pageNumber, id });
      gesture.current = handle
        ? { kind: "resize", id, corner: handle, orig: h.shape }
        : { kind: "move", id, startX: p.x, startY: p.y, orig: h.shape };
    } else {
      s.select(null);
      return;
    }
    ref.current!.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const p = point(e);
    if (g.kind === "draw") {
      setPreview({ id: null, shape: rectFromPoints(g.startX, g.startY, p.x, p.y) });
    } else if (g.kind === "move") {
      setPreview({
        id: g.id,
        shape: normalizeRect({ ...g.orig, x: g.orig.x + p.x - g.startX, y: g.orig.y + p.y - g.startY }),
      });
    } else {
      const { x, y, w, h } = g.orig;
      const left = g.corner === "tl" || g.corner === "bl" ? p.x : x;
      const right = g.corner === "tr" || g.corner === "br" ? p.x : x + w;
      const top = g.corner === "tl" || g.corner === "tr" ? p.y : y;
      const bottom = g.corner === "bl" || g.corner === "br" ? p.y : y + h;
      setPreview({ id: g.id, shape: rectFromPoints(left, top, right, bottom) });
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    const s = useEditorStore.getState();
    const preview = previewRef.current;
    if (g && preview) {
      if (g.kind === "draw" && tool !== "select") {
        // A click without dragging places a default-sized box.
        const shape =
          preview.shape.w < 0.02 || preview.shape.h < 0.02
            ? normalizeRect({ kind: "rect", x: g.startX - 0.1, y: g.startY - 0.05, w: 0.2, h: 0.1 })
            : preview.shape;
        s.addHotspot(pageNumber, shape, tool);
      } else if (g.kind !== "draw") {
        const o = g.orig;
        const n = preview.shape;
        if (o.x !== n.x || o.y !== n.y || o.w !== n.w || o.h !== n.h) s.updateHotspot(pageNumber, g.id, { shape: n });
      }
    }
    setPreview(null);
  };

  if (!page) return null;
  const items = overlays?.items ?? [];

  return (
    <div
      ref={ref}
      className={styles.page}
      style={{ width, height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        gesture.current = null;
        setPreview(null);
      }}
    >
      {page.images && (
        // eslint-disable-next-line @next/next/no-img-element -- page images come from our own API
        <img src={height > 900 ? page.images.xl : page.images.lg} alt={`Page ${pageNumber}`} draggable={false} />
      )}
      <span className={styles.pageNo}>{pageNumber}</span>
      {[...items]
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((h) => {
          const shape = preview?.id === h.id ? preview.shape : h.shape;
          if (shape.kind !== "rect") return null;
          const isSel = selected?.page === pageNumber && selected.id === h.id;
          const issue = hotspotIssue(h, pageCount);
          return (
            <div
              key={h.id}
              data-hotspot={h.id}
              className={`${styles.hs} ${styles[`hs_${h.action.type}`] ?? ""} ${isSel ? styles.hsSel : ""} ${issue ? styles.hsBad : ""}`}
              style={{
                left: `${shape.x * 100}%`,
                top: `${shape.y * 100}%`,
                width: `${shape.w * 100}%`,
                height: `${shape.h * 100}%`,
                pointerEvents: tool === "select" ? "auto" : "none",
              }}
              title={issue ?? h.label ?? ACTION_LABELS[h.action.type]}
            >
              {thumbOf(h) && (
                // eslint-disable-next-line @next/next/no-img-element -- media library thumbnail
                <img className={styles.hsMedia} src={thumbOf(h)!} alt="" draggable={false} />
              )}
              <span className={styles.hsLabel}>
                {issue ? "! " : ""}
                {h.label || ACTION_LABELS[h.action.type]}
              </span>
              {isSel &&
                (["tl", "tr", "bl", "br"] as const).map((c) => (
                  <i key={c} data-handle={c} className={`${styles.handle} ${styles[c]}`} />
                ))}
            </div>
          );
        })}
      {preview && preview.id === null && (
        <div
          className={`${styles.hs} ${styles.hsDraft}`}
          style={{
            left: `${preview.shape.x * 100}%`,
            top: `${preview.shape.y * 100}%`,
            width: `${preview.shape.w * 100}%`,
            height: `${preview.shape.h * 100}%`,
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page strip + pager
// ---------------------------------------------------------------------------

/** Width of one strip tile plus the gap after it (see .thumb in the CSS). */
const STRIP_STRIDE = 96;

function PageStrip({ layout }: { layout: "booklet" | "single" }) {
  const pages = useEditorStore((s) => s.pages);
  const spreadIndex = useEditorStore((s) => s.spread);
  const setSpread = useEditorStore((s) => s.setSpread);
  const overlays = useEditorStore((s) => s.overlays);
  const spreads = useMemo(() => toSpreads(pages.length, layout), [pages.length, layout]);
  // Only the thumbnails in view are rendered (fixed-width tiles), so 1,000 pages stay smooth.
  const listRef = useRef<HTMLDivElement>(null);
  const { start, end, reveal } = useHorizontalWindow(listRef, spreads.length, STRIP_STRIDE);

  useEffect(() => reveal(spreadIndex), [spreadIndex, reveal]);

  const label = (s: number[]) => (s.length > 1 ? `${s[0]}–${s[1]}` : `${s[0]}`);

  return (
    <div className={styles.strip}>
      <div className={styles.thumbs} ref={listRef}>
        <div className={styles.thumbsTrack} style={{ width: spreads.length * STRIP_STRIDE, paddingLeft: start * STRIP_STRIDE }}>
        {spreads.slice(start, end).map((s, j) => {
          const i = start + j;
          const count = s.reduce((n, p) => n + (overlays[p]?.items.length ?? 0), 0);
          return (
            <button
              key={i}
              type="button"
              className={`${styles.thumb} ${i === spreadIndex ? styles.thumbOn : ""}`}
              onClick={() => setSpread(i)}
              aria-label={`Pages ${label(s)}${count ? `, ${count} hotspots` : ""}`}
              aria-current={i === spreadIndex}
            >
              <span className={styles.thumbImgs}>
                {s.map((n) =>
                  pages[n - 1]?.images ? (
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our own API
                    <img key={n} src={pages[n - 1].images!.thumb} alt="" loading="lazy" />
                  ) : null,
                )}
              </span>
              <span className={styles.thumbLabel}>
                {label(s)}
                {count > 0 && <em>{count}</em>}
              </span>
            </button>
          );
        })}
        </div>
      </div>
      <div className={styles.pager}>
        <Button size="sm" onClick={() => setSpread(Math.max(0, spreadIndex - 1))} disabled={spreadIndex === 0} aria-label="Previous pages">
          ◀
        </Button>
        <span>
          {spreads[spreadIndex] ? label(spreads[spreadIndex]) : ""} / {pages.length}
        </span>
        <Button
          size="sm"
          onClick={() => setSpread(Math.min(spreads.length - 1, spreadIndex + 1))}
          disabled={spreadIndex >= spreads.length - 1}
          aria-label="Next pages"
        >
          ▶
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Properties panel
// ---------------------------------------------------------------------------

function Properties({ pageCount }: { pageCount: number }) {
  const selected = useEditorStore((s) => s.selected);
  const hotspot = useEditorStore((s) =>
    s.selected ? s.overlays[s.selected.page]?.items.find((h) => h.id === s.selected!.id) : undefined,
  );
  const spreadPages = useEditorStore((s) => s.pages.length);

  if (!selected || !hotspot) {
    return (
      <aside className={styles.props}>
        <h2>Hotspots</h2>
        <p className={styles.muted}>Pick a tool on the left and drag on a page to add a hotspot. Click a hotspot to edit it.</p>
        <ul className={styles.shortcuts}>
          <li><kbd>V</kbd> select, <kbd>P</kbd> product, <kbd>L</kbd> link, <kbd>J</kbd> page jump</li>
          <li><kbd>Del</kbd> delete, <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate</li>
          <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> undo, arrows nudge (Shift = more)</li>
          <li><kbd>←</kbd> <kbd>→</kbd> change pages when nothing is selected</li>
        </ul>
        <p className={styles.muted}>{spreadPages} pages · use ✦ Auto hotspots to add links and products found on the pages.</p>
      </aside>
    );
  }

  return <HotspotForm key={hotspot.id} page={selected.page} hotspot={hotspot} pageCount={pageCount} />;
}

function HotspotForm({ page, hotspot, pageCount }: { page: number; hotspot: Hotspot; pageCount: number }) {
  const { updateHotspot, setAction, removeHotspot, duplicateHotspot } = useEditorStore.getState();
  const issue = hotspotIssue(hotspot, pageCount);
  const a = hotspot.action;
  const set = (patch: Partial<HotspotAction>) => setAction(page, hotspot.id, { ...a, ...patch } as HotspotAction);
  const shape = hotspot.shape.kind === "rect" ? hotspot.shape : null;

  return (
    <aside className={styles.props}>
      <div className={styles.propsHead}>
        <h2>{ACTION_LABELS[a.type]} hotspot</h2>
        <span className={styles.muted}>p.{page}</span>
      </div>
      {issue && <p className={styles.issue}>{issue}</p>}

      {a.type === "link" && (
        <>
          <Field label="Address" hint="https://…, mailto:name@shop.com or tel:+31…">
            <input value={a.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://shop.example/product" />
          </Field>
          <label className={styles.check}>
            <input type="checkbox" checked={a.newTab} onChange={(e) => set({ newTab: e.target.checked })} /> Open in a new tab
          </label>
        </>
      )}

      {a.type === "page" && (
        <Field label="Go to page">
          <input type="number" min={1} max={pageCount} value={a.page} onChange={(e) => set({ page: Number(e.target.value) || 1 })} />
        </Field>
      )}

      {a.type === "product" && <ProductSkus skus={a.skus} onChange={(skus) => set({ skus })} />}
      {a.type === "product" && (
        <Select
          label="When clicked"
          value={a.open}
          onChange={(open) => set({ open })}
          options={[
            { value: "overlay", label: "Side panel", description: "Product details beside the pages" },
            { value: "modal", label: "Full-page view", description: "Large product view over the catalog" },
            { value: "shop", label: "Shop page in a new tab", description: "Opens the product's link" },
          ]}
        />
      )}
      {a.type === "product" && (
        <label className={styles.check}>
          <input type="checkbox" checked={!!a.quickAdd} onChange={(e) => set({ quickAdd: e.target.checked })} /> Quick add-to-cart button
          <small className={styles.checkHint}>
            Shows “+ Add to cart” on the hotspot{a.skus.length > 1 ? " (adds the first product)" : ""}. Readers add it without opening the product.
          </small>
        </label>
      )}

      {a.type === "image" && <ImageFields action={a} onChange={set} />}
      {a.type === "slideshow" && <SlideshowFields action={a} onChange={set} />}

      {a.type === "video" && (
        <>
          <Select
            label="Video from"
            value={a.source === "upload" ? "upload" : "link"}
            onChange={(v) => set(v === "upload" ? { source: "upload", url: undefined } : { source: "youtube", assetId: undefined })}
            options={[
              { value: "link", label: "YouTube, Vimeo or a link" },
              { value: "upload", label: "Media library", description: "An MP4 you uploaded" },
            ]}
          />
          {a.source === "upload" ? (
            <AssetField kind="video" assetId={a.assetId ?? ""} onChange={(assetId) => set({ assetId })} />
          ) : (
            <Field label="Video link" hint="YouTube, Vimeo or a direct .mp4 address">
              <input value={a.url ?? ""} onChange={(e) => set({ url: e.target.value, source: /vimeo/i.test(e.target.value) ? "vimeo" : "youtube" })} placeholder="https://www.youtube.com/watch?v=…" />
            </Field>
          )}
          <Select
            label="Play"
            value={a.display}
            onChange={(display) => set({ display })}
            options={[
              { value: "popup", label: "In a popup" },
              { value: "inline", label: "On the page" },
            ]}
          />
          <label className={styles.check}>
            <input type="checkbox" checked={a.autoplay} onChange={(e) => set({ autoplay: e.target.checked })} /> Autoplay (muted)
          </label>
        </>
      )}

      {a.type === "external" && (
        <>
          <Field label="Page to show" hint="Shown in a lightbox. Some sites block this.">
            <input value={a.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://forms.example/signup" />
          </Field>
          <div className={styles.row2}>
            <Field label="Max width (px)">
              <input type="number" min={200} value={a.maxWidth ?? ""} onChange={(e) => set({ maxWidth: e.target.value ? Number(e.target.value) : undefined })} />
            </Field>
            <Field label="Max height (px)">
              <input type="number" min={200} value={a.maxHeight ?? ""} onChange={(e) => set({ maxHeight: e.target.value ? Number(e.target.value) : undefined })} />
            </Field>
          </div>
        </>
      )}

      {a.type === "custom" && <CustomFields action={a} onChange={(patch) => set(patch)} />}

      <hr />
      <Field label="Label" hint="Used for analytics and screen readers">
        <input
          value={hotspot.label ?? ""}
          maxLength={200}
          onChange={(e) => updateHotspot(page, hotspot.id, { label: e.target.value || undefined })}
          placeholder={ACTION_LABELS[a.type]}
        />
      </Field>
      <Select
        label="Marker readers see"
        value={hotspot.style?.icon ?? "pulse"}
        onChange={(icon) => updateHotspot(page, hotspot.id, { style: { ...hotspot.style, icon } })}
        options={[
          { value: "pulse", label: "Pulsing dot" },
          { value: "tag", label: "Tag with label" },
          { value: "hidden", label: "None", description: "The area highlights on hover" },
        ]}
      />
      {shape && (
        <p className={styles.muted}>
          Position: x {(shape.x * 100).toFixed(1)}% · y {(shape.y * 100).toFixed(1)}% · {(shape.w * 100).toFixed(1)} ×{" "}
          {(shape.h * 100).toFixed(1)}%
        </p>
      )}
      <div className={styles.propsActions}>
        <Button size="sm" onClick={() => duplicateHotspot(page, hotspot.id)}>
          Duplicate
        </Button>
        <Button size="sm" variant="danger" onClick={() => removeHotspot(page, hotspot.id)}>
          Delete
        </Button>
      </div>
    </aside>
  );
}

// ---- media hotspots -----------------------------------------------------------

type ImageAction = Extract<HotspotAction, { type: "image" }>;
type SlideshowAction = Extract<HotspotAction, { type: "slideshow" }>;

/** One asset with a thumbnail and a "Choose…" button that opens the media library. */
function AssetField({ kind, assetId, onChange }: { kind: "image" | "video"; assetId: string; onChange: (id: string) => void }) {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const assets = useAssets(ws, { kind });
  const [picking, setPicking] = useState(false);
  const item = assets.data?.find((x) => x.id === assetId);
  return (
    <div className={styles.field}>
      <span>{kind === "image" ? "Image" : "Video file"}</span>
      <div className={styles.assetPick}>
        <span className={styles.assetThumb}>
          {item?.thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- thumbnail from our API
            <img src={item.thumbUrl} alt="" />
          ) : item ? (
            <b>▶</b>
          ) : null}
        </span>
        <span className={styles.assetName}>{item?.fileName ?? (assetId ? "Missing from the library" : "None chosen")}</span>
        <Button size="sm" onClick={() => setPicking(true)}>
          {assetId ? "Change…" : "Choose…"}
        </Button>
      </div>
      {picking && (
        <MediaPicker ws={ws} open kind={kind} initial={assetId ? [assetId] : []} onClose={() => setPicking(false)} onPick={([id]) => onChange(id)} />
      )}
    </div>
  );
}

function ImageFields({ action, onChange }: { action: ImageAction; onChange: (patch: Partial<ImageAction>) => void }) {
  return (
    <>
      <AssetField kind="image" assetId={action.assetId} onChange={(assetId) => onChange({ assetId })} />
      <Select
        label="Show"
        value={action.display}
        onChange={(display) => onChange({ display })}
        options={[
          { value: "click", label: "Large, when clicked", description: "Readers click the area to open the image" },
          { value: "embed", label: "On the page", description: "The image fills the hotspot area" },
          { value: "both", label: "On the page, larger when clicked" },
        ]}
      />
      <Field label="Description" hint="For screen readers and when the image cannot load">
        <input value={action.alt} maxLength={300} onChange={(e) => onChange({ alt: e.target.value })} placeholder="Linen sofa in a sunny living room" />
      </Field>
    </>
  );
}

function SlideshowFields({ action, onChange }: { action: SlideshowAction; onChange: (patch: Partial<SlideshowAction>) => void }) {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const assets = useAssets(ws, { kind: "image" });
  const [picking, setPicking] = useState(false);
  const byId = new Map((assets.data ?? []).map((x) => [x.id, x]));
  const ids = action.assetIds;
  return (
    <>
      <div className={styles.field}>
        <span>Images · {ids.length} of 10</span>
        {ids.length > 0 && (
          <ol className={styles.slides}>
            {ids.map((id, i) => {
              const item = byId.get(id);
              return (
                <li key={id}>
                  <span className={styles.assetThumb}>
                    {item?.thumbUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- thumbnail from our API
                      <img src={item.thumbUrl} alt="" />
                    )}
                  </span>
                  <span className={styles.assetName}>{item?.fileName ?? "Missing from the library"}</span>
                  <span className={styles.chipBtns}>
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => onChange({ assetIds: swap(ids, i, i - 1) })}>
                      ↑
                    </button>
                    <button type="button" aria-label="Remove" onClick={() => onChange({ assetIds: ids.filter((x) => x !== id) })}>
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <div>
          <Button size="sm" onClick={() => setPicking(true)}>
            {ids.length ? "Change images…" : "Choose images…"}
          </Button>
        </div>
      </div>
      <Select
        label="Next image every"
        value={String(action.intervalMs)}
        onChange={(v) => onChange({ intervalMs: Number(v) })}
        options={["2000", "3000", "4000", "5000", "8000"].map((v) => ({ value: v, label: `${Number(v) / 1000} seconds` }))}
      />
      {picking && (
        <MediaPicker
          ws={ws}
          open
          kind="image"
          multiple
          initial={ids}
          onClose={() => setPicking(false)}
          onPick={(picked) => onChange({ assetIds: picked.slice(0, 10) })}
        />
      )}
    </>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** SKU chips + a search box that suggests products from the workspace's feeds. */
const swap = <T,>(list: T[], a: number, b: number) => {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
};

function ProductSkus({ skus, onChange }: { skus: string[]; onChange: (skus: string[]) => void }) {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  // Names and photos for the chips (one request for all SKUs on the hotspot).
  const cards = useQuery({
    queryKey: ["editor-products", id, skus],
    queryFn: () => apiFetch<ProductCard[]>("/v/products/resolve", { method: "POST", body: { publicationId: id, skus } }),
    enabled: skus.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const cardBySku = new Map((cards.data ?? []).map((c) => [c.sku, c]));
  const [value, setValue] = useState("");
  const [active, setActive] = useState(0);
  const term = useDebouncedValue(value.trim(), 200);
  const results = useProducts(ws, { q: term, limit: 8 }, term.length >= 2);
  const suggestions = (term.length >= 2 ? results.data ?? [] : []).filter((p) => !skus.includes(p.sku));

  const addSkus = (list: string[]) => {
    if (list.length) onChange([...new Set([...skus, ...list])]);
    setValue("");
    setActive(0);
  };
  const addTyped = () =>
    addSkus(
      value
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    );

  return (
    <div className={styles.field}>
      <span>
        Products{skus.length > 1 && <small className={styles.muted}> · {skus.length} in one hotspot, shown together</small>}
      </span>
      {skus.length > 0 && (
        <ul className={styles.productChips}>
          {skus.map((s, i) => {
            const card = cardBySku.get(s);
            const missing = cards.isSuccess && !card;
            return (
              <li key={s} className={missing ? styles.chipMissing : undefined} title={missing ? "Not found in your product feeds" : undefined}>
                {card?.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product photo from the feed
                  <img src={card.images[0]} alt="" />
                ) : (
                  <span className={styles.chipImg} aria-hidden="true" />
                )}
                <span className={styles.chipText}>
                  <b>{card?.title ?? (missing ? "Unknown product" : s)}</b>
                  <code>{s}</code>
                </span>
                <span className={styles.chipBtns}>
                  <button type="button" aria-label={`Move ${s} up`} disabled={i === 0} onClick={() => onChange(swap(skus, i, i - 1))}>
                    ↑
                  </button>
                  <button type="button" aria-label={`Remove ${s}`} onClick={() => onChange(skus.filter((x) => x !== s))}>
                    ×
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className={styles.skuSearch}>
        <div className={styles.inline}>
          <input
            value={value}
            placeholder="Search name or SKU…"
            aria-label="Search products or type a SKU"
            role="combobox"
            aria-controls="sku-suggestions"
            aria-expanded={suggestions.length > 0}
            aria-autocomplete="list"
            onChange={(e) => {
              setValue(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && suggestions.length) {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, suggestions.length - 1));
              } else if (e.key === "ArrowUp" && suggestions.length) {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (suggestions[active]) addSkus([suggestions[active].sku]);
                else addTyped();
              }
            }}
          />
          <Button size="sm" onClick={addTyped} disabled={!value.trim()}>
            Add
          </Button>
        </div>
        {suggestions.length > 0 && (
          <ul id="sku-suggestions" className={styles.suggestions} role="listbox" aria-label="Matching products">
            {suggestions.map((p, i) => (
              <li
                key={p.id}
                role="option"
                aria-selected={i === active}
                className={i === active ? styles.suggestionOn : undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addSkus([p.sku])}
              >
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- retailer image URL from the feed
                  <img src={p.image} alt="" />
                ) : (
                  <span className={styles.noImg} />
                )}
                <span>
                  <b>{p.title}</b>
                  <small>
                    {p.sku} · {formatPrice(p.salePrice ?? p.price, p.currency)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <small>Pick from your product feed, or type SKUs separated by commas.</small>
    </div>
  );
}

function CustomFields({
  action,
  onChange,
}: {
  action: Extract<HotspotAction, { type: "custom" }>;
  onChange: (patch: Partial<Extract<HotspotAction, { type: "custom" }>>) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(action.config, null, 2));
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Field label="Action key" hint="Your website's script receives this, e.g. add_to_cart">
        <input value={action.key} onChange={(e) => onChange({ key: e.target.value.toLowerCase() })} />
      </Field>
      <label className={styles.field}>
        <span>Data (JSON)</span>
        <textarea
          rows={5}
          value={text}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            try {
              const v = JSON.parse(e.target.value || "{}");
              if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("Use an object, e.g. {\"sku\": \"A1\"}");
              setError(null);
              onChange({ config: v });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Invalid JSON");
            }
          }}
        />
        {error ? <small className={styles.issueText}>{error}</small> : <small>Sent with the event, e.g. {`{"sku": "MG-1100"}`}</small>}
      </label>
    </>
  );
}
