"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { RAIL_ICONS } from "./railIcons";
import { useCustomScript } from "@/hooks/useCustomScript";
import { useElementSize } from "@/hooks/useElementSize";
import type { ProductCard, ViewerManifest } from "@/types/api";
import type { Hotspot, HotspotAction } from "@/types/overlay";
import { resolveSidebar } from "@/types/settings";
import { apiFetch } from "@/utils/apiClient";
import { fitSpreadHeight, spreadLabel, toSpreads } from "@/utils/geometry";
import { videoEmbedUrl } from "@/utils/hotspots";
import styles from "./FlipbookViewer.module.css";
import { useAnalytics } from "./hooks/useAnalytics";
import { usePageChunks } from "./hooks/usePageChunks";
import { useSaved, useCart } from "./hooks/useSavedAndCart";
import { ImageLightbox } from "./overlays/ImageLightbox";
import { Lightbox } from "./overlays/Lightbox";
import { PageGrid } from "./overlays/PageGrid";
import { ProductPanel } from "./overlays/ProductPanel";
import { PageTurn } from "./PageTurn";
import { PageView, uploadedVideo } from "./PageView";
import { CartPanel } from "./panels/CartPanel";
import { ContentsPanel } from "./panels/ContentsPanel";
import { PagesPanel } from "./panels/PagesPanel";
import { ProductsOnPagePanel } from "./panels/ProductsOnPagePanel";
import { SavedPanel } from "./panels/SavedPanel";
import { SearchPanel } from "./panels/SearchPanel";
import { RailButton, ShareButton } from "./Rail";
import {
  type Panel,
  PANEL_TITLES,
  type Overlay,
  type OnScreenProduct,
} from "./types";

/**
 * The reader itself: page state and navigation, the side rail and panels, the stage with the
 * current spread, and what happens when a hotspot is clicked (runAction).
 */

export function Reader({
  m,
  embed,
  initialPage,
}: {
  m: ViewerManifest;
  embed: boolean;
  initialPage: number;
}) {
  const pageCount = m.pages.length;
  const isPreview = m.version === null;
  const sidebar = resolveSidebar(m.settings);
  const accent = m.settings.theme?.accentColor;
  const [narrow, setNarrow] = useState(false);
  const [mode, setMode] = useState<"single" | "double" | null>(null);
  const preferSingle =
    m.publication.layout === "single" || m.settings.defaultView === "single";
  const effectiveMode = mode ?? (narrow || preferSingle ? "single" : "double");
  const spreads = useMemo(
    () =>
      toSpreads(pageCount, effectiveMode === "double" ? "booklet" : "single"),
    [pageCount, effectiveMode],
  );
  const [page, setPage] = useState(() =>
    Math.min(Math.max(1, initialPage), pageCount),
  );
  const spreadIndex = Math.max(
    0,
    spreads.findIndex((s) => s.includes(page)),
  );
  const spread = useMemo(() => spreads[spreadIndex] ?? [1], [spreads, spreadIndex]);
  const wanted = [
    ...(spreads[spreadIndex - 1] ?? []),
    ...spread,
    ...(spreads[spreadIndex + 1] ?? []),
  ];
  const loaded = usePageChunks(m, wanted);
  const assets = loaded.assets;
  const [panel, setPanel] = useState<Panel>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [saved, setSaved] = useSaved(m.publication.id);
  const cart = useCart(m.publication.id, m.settings.currency ?? "EUR");
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  const [direction, setDirection] = useState<1 | -1>(1);
  const pageEffect = m.settings.pageEffect ?? "slide";
  const pageNumbers = m.settings.pageNumbers ?? "bar";
  /** The spread being turned away from, while the "Page flip" effect draws it (about 0.6 s). */
  const [turn, setTurn] = useState<{ from: number[]; dir: 1 | -1 } | null>(null);
  const [gridOpen, setGridOpen] = useState(false);
  const track = useAnalytics(m.publication.id, !isPreview, {
    measurementId: m.settings.googleAnalyticsId,
    publicationName: m.publication.name,
  });
  const stageRef = useRef<HTMLDivElement>(null);
  const box = useElementSize(stageRef, { w: 900, h: 600 });

  useLayoutEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 760);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const go = useCallback(
    (target: number) => {
      const t = Math.min(Math.max(1, target), pageCount);
      const dir = t >= page ? 1 : -1;
      setDirection(dir);
      setPage(t);
      const animate = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (pageEffect === "flip" && animate && !spread.includes(t)) setTurn({ from: spread, dir });
    },
    [page, pageCount, pageEffect, spread],
  );
  useEffect(() => {
    if (!turn) return;
    const t = setTimeout(() => setTurn(null), 650);
    return () => clearTimeout(t);
  }, [turn]);

  // The workspace's custom code (never in draft previews), sandboxed — see utils/viewerScript.ts.
  const scriptInfo = useMemo(
    () => ({
      publication: {
        id: m.publication.id,
        slug: m.publication.slug,
        name: m.publication.name,
        pageCount,
      },
      workspace: { slug: m.workspace.slug, name: m.workspace.name },
      platform: (narrow
        ? "mobile"
        : typeof window !== "undefined" && window.innerWidth < 1024
          ? "tablet"
          : "desktop") as "desktop" | "tablet" | "mobile",
    }),
    [m.publication, m.workspace, pageCount, narrow],
  );
  const {
    frameRef: scriptFrameRef,
    srcDoc: scriptDoc,
    emit,
    cartCount,
    productOverride,
  } = useCustomScript(
    isPreview ? undefined : m.settings.codeInjection,
    scriptInfo,
    {
      goToPage: go,
      openExternal: (url, o) =>
        setOverlay({
          kind: "external",
          url,
          maxWidth: o.width,
          maxHeight: o.height,
        }),
    },
  );
  // Without custom code (and in draft previews, where it never runs) the reader has its own cart.
  const builtInCart = !scriptDoc;
  const queryClient = useQueryClient();
  /** "+ Add to cart" on a product hotspot: adds its first product with its live price. */
  async function quickAdd(h: Hotspot, pageNumber: number) {
    if (h.action.type !== "product") return;
    if (!builtInCart) return runAction(h, pageNumber); // the workspace's own cart code decides
    const sku = h.action.skus[0];
    try {
      const found = await queryClient.fetchQuery({
        queryKey: ["products", m.publication.id, [sku]],
        queryFn: () =>
          apiFetch<ProductCard[]>("/v/products/resolve", {
            method: "POST",
            body: { publicationId: m.publication.id, skus: [sku] },
          }),
        staleTime: 60_000,
      });
      const p = found[0];
      if (!p) return setToast("This product is not available right now");
      if (/out/i.test(p.availability ?? ""))
        return setToast(`${p.title} is out of stock`);
      addToCart(p);
    } catch {
      setToast("Could not add to cart. Check your connection.");
    }
  }
  function addToCart(p: ProductCard) {
    cart.add(p);
    track({ type: "cta", sku: p.sku, page });
    setToast(`${p.title} added to cart`);
  }

  useEffect(() => {
    track({ type: "view" });
    emit("open", { publication: scriptInfo.publication });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened publication
  }, [track]);

  const spreadKey = spread.join("-");
  useEffect(() => {
    const pagesShown = spreadKey.split("-").map(Number);
    pagesShown.forEach((p) => track({ type: "page", page: p }));
    emit("page", { pages: pagesShown });
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("page", String(pagesShown[0]));
      window.history.replaceState(null, "", url);
    } catch {}
  }, [spreadKey, track, emit]);
  const next = () =>
    spreads[spreadIndex + 1] && go(spreads[spreadIndex + 1][0]);
  const prev = () =>
    spreads[spreadIndex - 1] && go(spreads[spreadIndex - 1][0]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      if (e.key === "Escape") {
        if (gridOpen) setGridOpen(false);
        else if (overlay) setOverlay(null);
        else setPanel(null);
      }
      if (overlay || gridOpen) return;
      if (
        (e.key === "ArrowRight" || e.key === "PageDown") &&
        spreads[spreadIndex + 1]
      )
        go(spreads[spreadIndex + 1][0]);
      if (
        (e.key === "ArrowLeft" || e.key === "PageUp") &&
        spreads[spreadIndex - 1]
      )
        go(spreads[spreadIndex - 1][0]);
      if (e.key === "Home") go(1);
      if (e.key === "End") go(pageCount);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, overlay, gridOpen, pageCount, spreadIndex, spreads]);

  // Swipe on touch devices
  const swipe = useRef<number | null>(null);
  // Which slide each slideshow shows now, so a click opens the lightbox on that image.
  const slideIndex = useRef(new Map<string, number>());

  function runAction(h: Hotspot, pageNumber: number) {
    track({ type: "hotspot", page: pageNumber, hotspotId: h.id });
    const a: HotspotAction = h.action;
    emit("hotspot", {
      hotspotId: h.id,
      type: a.type,
      page: pageNumber,
      label: h.label ?? null,
    });
    switch (a.type) {
      case "link":
        if (a.newTab && /^https?:/i.test(a.url))
          window.open(a.url, "_blank", "noopener,noreferrer");
        else window.location.assign(a.url);
        break;
      case "page":
        go(a.page);
        break;
      case "product":
        emit("product", { skus: a.skus, page: pageNumber, hotspotId: h.id });
        // Custom code may replace the built-in panel (api.setProductAction).
        if (productOverride) break;
        if (a.open === "shop") {
          // Open the tab during the click (browsers block it later), then load the product page.
          const tab = window.open("", "_blank");
          queryClient
            .fetchQuery({
              queryKey: ["products", m.publication.id, a.skus],
              queryFn: () =>
                apiFetch<ProductCard[]>("/v/products/resolve", {
                  method: "POST",
                  body: { publicationId: m.publication.id, skus: a.skus },
                }),
              staleTime: 60_000,
            })
            .then((found) => {
              const url = found.find((p) => p.url)?.url;
              track({
                type: "product",
                sku: a.skus[0],
                hotspotId: h.id,
                page: pageNumber,
              });
              if (url && tab) {
                tab.opener = null;
                tab.location.href = url;
                track({
                  type: "cta",
                  sku: a.skus[0],
                  hotspotId: h.id,
                  page: pageNumber,
                });
              } else {
                tab?.close();
                setOverlay({ kind: "products", skus: a.skus, hotspot: h }); // no shop link: show details instead
              }
            })
            .catch(() => tab?.close());
          break;
        }
        setOverlay({ kind: "products", skus: a.skus, hotspot: h });
        break;
      case "video": {
        const src =
          a.source === "upload"
            ? uploadedVideo(assets, a.assetId)
            : videoEmbedUrl(a.url ?? "", a.autoplay);
        if (src) setOverlay({ kind: "video", src });
        break;
      }
      case "image": {
        const img = assets[a.assetId];
        if (img && a.display !== "embed")
          setOverlay({
            kind: "images",
            images: [{ url: img.url, alt: a.alt }],
            index: 0,
          });
        break;
      }
      case "slideshow": {
        const images = a.assetIds.flatMap((id) =>
          assets[id] ? [{ url: assets[id].url, alt: h.label ?? "" }] : [],
        );
        if (images.length)
          setOverlay({
            kind: "images",
            images,
            index: slideIndex.current.get(h.id) ?? 0,
          });
        break;
      }
      case "external":
        setOverlay({
          kind: "external",
          url: a.url,
          maxWidth: a.maxWidth,
          maxHeight: a.maxHeight,
        });
        break;
      case "custom": {
        const detail = {
          key: a.key,
          config: a.config,
          hotspotId: h.id,
          page: pageNumber,
        };
        emit(`custom:${a.key}`, {
          config: a.config,
          hotspotId: h.id,
          page: pageNumber,
        });
        window.dispatchEvent(new CustomEvent("flipbook:action", { detail }));
        if (window.parent !== window)
          window.parent.postMessage(
            { type: "flipbook:action", ...detail },
            "*",
          );
        break;
      }
      default:
        break;
    }
  }

  const metas = spread.map((n) => m.pages[n - 1]).filter(Boolean);
  // Products with a hotspot on the pages on screen: the first hotspot per SKU, in page order.
  const productsOnScreen: OnScreenProduct[] = [];
  for (const n of spread) {
    for (const h of loaded.pages.get(n)?.overlays.items ?? []) {
      if (h.action.type !== "product") continue;
      for (const sku of h.action.skus)
        if (!productsOnScreen.some((p) => p.sku === sku))
          productsOnScreen.push({ sku, page: n, hotspot: h });
    }
  }
  const pad = narrow ? 16 : 56;
  // "Under each page" needs a line below the pages.
  const height = Math.min(
    fitSpreadHeight(metas, box, pad, 120),
    pageNumbers === "onPage" ? Math.max(120, box.h - pad - 28) : Infinity,
  );
  // A real two-page turn needs two pages on both sides; otherwise the whole spread swings in.
  const bookTurn =
    turn && turn.from.length === 2 && spread.length === 2 ? turn : null;
  const spreadAnimation =
    pageEffect === "none"
      ? ""
      : pageEffect === "fade"
        ? styles.fadeIn
        : pageEffect === "flip"
          ? bookTurn
            ? ""
            : direction > 0
              ? styles.swingNext
              : styles.swingPrev
          : direction > 0
            ? styles.inNext
            : styles.inPrev;
  const label = spreadLabel(spread);
  const togglePanel = (p: Exclude<Panel, null>) =>
    setPanel(panel === p ? null : p);

  return (
    <div
      className={`${styles.reader} ${embed ? styles.embed : ""}`}
      style={
        accent
          ? ({
              ["--r-accent"]: accent,
              ["--r-accent-soft"]: `${accent}1f`,
            } as CSSProperties)
          : undefined
      }
    >
      {scriptDoc && (
        <iframe
          ref={scriptFrameRef}
          srcDoc={scriptDoc}
          sandbox="allow-scripts"
          title="Custom code"
          aria-hidden="true"
          tabIndex={-1}
          className={styles.scriptFrame}
        />
      )}
      <title>{`${m.publication.name} · ${m.workspace.name}`}</title>
      {isPreview && (
        <div className={styles.previewBar}>
          Draft preview · readers see the last published version
        </div>
      )}

      {!embed && (
        <header className={styles.top}>
          <div className={styles.brand}>
            <span className={styles.logo} aria-hidden="true">
              {m.workspace.name.slice(0, 1).toUpperCase()}
            </span>
            <span className={styles.brandName}>{m.workspace.name}</span>
            <span className={styles.pubName}>· {m.publication.name}</span>
          </div>
          <div className={styles.controls}>
            {(pageNumbers === "bar" || pageNumbers === "top") && (
              <span className={styles.pageInfo}>
                Page {label} of {pageCount}
              </span>
            )}
            {!narrow && (
              <div className={styles.seg} role="group" aria-label="Page view">
                <button
                  type="button"
                  aria-pressed={effectiveMode === "single"}
                  onClick={() => setMode("single")}
                >
                  1 page
                </button>
                <button
                  type="button"
                  aria-pressed={effectiveMode === "double"}
                  onClick={() => setMode("double")}
                >
                  2 pages
                </button>
              </div>
            )}
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() =>
                (document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
                ).catch(() => {})
              }
              aria-label="Full screen"
              title="Full screen"
            >
              ⤢
            </button>
          </div>
        </header>
      )}

      <div className={styles.body}>
        {sidebar.length > 0 && (
          <nav className={styles.rail} aria-label="Reader tools">
            {sidebar.map((key) => {
              switch (key) {
                case "contents":
                  return m.toc.length === 0 ? null : (
                    <RailButton
                      key={key}
                      label="Contents"
                      on={panel === "contents"}
                      onClick={() => togglePanel("contents")}
                      icon={RAIL_ICONS.contents}
                    />
                  );
                case "pages":
                  return (
                    <RailButton
                      key={key}
                      label="Pages"
                      on={panel === "pages"}
                      onClick={() => togglePanel("pages")}
                      icon={RAIL_ICONS.pages}
                    />
                  );
                case "overview":
                  return (
                    <RailButton
                      key={key}
                      label="All pages"
                      on={gridOpen}
                      onClick={() => setGridOpen(true)}
                      icon={RAIL_ICONS.overview}
                    />
                  );
                case "products":
                  return (
                    <RailButton
                      key={key}
                      label="Products"
                      badge={productsOnScreen.length || undefined}
                      on={panel === "products"}
                      onClick={() => togglePanel("products")}
                      icon={RAIL_ICONS.products}
                    />
                  );
                case "search":
                  // Search reads the published text; drafts have none yet.
                  return isPreview ? null : (
                    <RailButton
                      key={key}
                      label="Search"
                      on={panel === "search"}
                      onClick={() => togglePanel("search")}
                      icon={RAIL_ICONS.search}
                    />
                  );
                case "saved":
                  return (
                    <RailButton
                      key={key}
                      label="Saved"
                      badge={saved.length || undefined}
                      on={panel === "saved"}
                      onClick={() => togglePanel("saved")}
                      icon={RAIL_ICONS.saved}
                    />
                  );
                case "share":
                  return <ShareButton key={key} />;
                case "cart":
                  return (
                    <RailButton
                      key={key}
                      label="Cart"
                      badge={
                        (builtInCart ? cart.count : cartCount) || undefined
                      }
                      on={panel === "cart"}
                      onClick={() =>
                        builtInCart ? togglePanel("cart") : emit("cart", {})
                      }
                      icon={RAIL_ICONS.cart}
                    />
                  );
              }
            })}
          </nav>
        )}

        {panel && narrow && (
          <button
            type="button"
            className={styles.panelBackdrop}
            aria-label="Close panel"
            onClick={() => setPanel(null)}
          />
        )}
        {panel && (
          <aside className={styles.panel} aria-label={PANEL_TITLES[panel]}>
            <div className={styles.panelHead}>
              <b>{PANEL_TITLES[panel]}</b>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => setPanel(null)}
                aria-label="Close panel"
                title="Close (Esc)"
              >
                ×
              </button>
            </div>
            <button
              type="button"
              className={styles.panelTab}
              onClick={() => setPanel(null)}
              aria-label="Hide panel"
              title="Hide panel"
            >
              ‹
            </button>
            <div className={styles.panelBody}>
              {panel === "contents" && (
                <ContentsPanel
                  toc={m.toc}
                  current={spread}
                  onPick={(p) => (go(p), narrow && setPanel(null))}
                />
              )}
              {panel === "pages" && (
                <PagesPanel
                  pages={m.pages}
                  spreads={spreads}
                  current={spreadIndex}
                  onPick={(p) => (go(p), narrow && setPanel(null))}
                />
              )}
              {panel === "search" && (
                <SearchPanel
                  ws={m.workspace.slug}
                  slug={m.publication.slug}
                  onPick={(p) => go(p)}
                />
              )}
              {panel === "saved" && (
                <SavedPanel
                  items={saved}
                  onRemove={(sku) =>
                    setSaved(saved.filter((s) => s.sku !== sku))
                  }
                />
              )}
              {panel === "products" && (
                <ProductsOnPagePanel
                  publicationId={m.publication.id}
                  currency={m.settings.currency ?? "EUR"}
                  items={productsOnScreen}
                  qtyOf={cart.qtyOf}
                  onSetQty={cart.setQty}
                  onOpen={(item) => {
                    setOverlay({
                      kind: "products",
                      skus: [item.sku],
                      hotspot: item.hotspot,
                    });
                    if (narrow) setPanel(null);
                  }}
                  onAdd={builtInCart ? addToCart : undefined}
                />
              )}
              {panel === "cart" && (
                <CartPanel
                  publicationId={m.publication.id}
                  preview={isPreview}
                  ordersEnabled={m.settings.orders !== false}
                  items={cart.items}
                  onChange={cart.setItems}
                  onToast={setToast}
                />
              )}
            </div>
          </aside>
        )}

        <main
          ref={stageRef}
          className={styles.stage}
          onPointerDown={(e) =>
            (swipe.current = e.pointerType === "touch" ? e.clientX : null)
          }
          onPointerUp={(e) => {
            if (swipe.current == null) return;
            const dx = e.clientX - swipe.current;
            swipe.current = null;
            if (dx < -50) next();
            if (dx > 50) prev();
          }}
        >
          <button
            type="button"
            className={`${styles.nav} ${styles.navPrev}`}
            onClick={prev}
            disabled={spreadIndex === 0}
            aria-label="Previous page"
          >
            ‹
          </button>
          <div className={styles.spreadWrap}>
          <div
            key={spreadIndex}
            className={`${styles.spread} ${spreadAnimation}`}
          >
            {metas.map((p) => (
              <PageView
                key={p.pageNumber}
                meta={p}
                page={loaded.pages.get(p.pageNumber)}
                failed={!!loaded.error}
                height={height}
                assets={assets}
                onSlide={(id, i) => {
                  slideIndex.current.set(id, i);
                }}
                onAction={(h) => runAction(h, p.pageNumber)}
                onQuickAdd={(h) => void quickAdd(h, p.pageNumber)}
                qtyOf={cart.qtyOf}
                onSetQty={cart.setQty}
              />
            ))}
            {bookTurn && (
              <PageTurn
                from={bookTurn.from}
                to={spread}
                dir={bookTurn.dir}
                height={height}
                metas={m.pages}
                loaded={loaded.pages}
              />
            )}
          </div>
          {pageNumbers === "onPage" && (
            <div className={styles.pageNums}>
              {metas.map((p) => (
                <span key={p.pageNumber} style={{ width: (height * p.width) / p.height }}>
                  {p.pageNumber}
                </span>
              ))}
            </div>
          )}
          </div>
          {pageNumbers === "counter" && (
            <span className={styles.pageCounter} aria-live="polite">
              {label} / {pageCount}
            </span>
          )}
          <button
            type="button"
            className={`${styles.nav} ${styles.navNext}`}
            onClick={next}
            disabled={spreadIndex >= spreads.length - 1}
            aria-label="Next page"
          >
            ›
          </button>
        </main>

        {overlay?.kind === "products" && (
          <ProductPanel
            publicationId={m.publication.id}
            currency={m.settings.currency ?? "EUR"}
            skus={overlay.skus}
            variant={
              overlay.hotspot.action.type === "product" &&
              overlay.hotspot.action.open === "modal"
                ? "modal"
                : "side"
            }
            saved={saved}
            onSave={(item) =>
              setSaved(
                saved.some((s) => s.sku === item.sku)
                  ? saved.filter((s) => s.sku !== item.sku)
                  : [...saved, item],
              )
            }
            onAdd={builtInCart ? addToCart : undefined}
            qtyOf={cart.qtyOf}
            onSetQty={cart.setQty}
            onOpenCart={() => {
              setOverlay(null);
              setPanel("cart");
            }}
            onClose={() => setOverlay(null)}
            onTrack={(sku, type) =>
              track({ type, sku, hotspotId: overlay.hotspot.id, page })
            }
          />
        )}
      </div>

      {toast && (
        <div className={styles.toast} role="status">
          {toast}
        </div>
      )}

      {gridOpen && (
        <PageGrid
          title={m.publication.name}
          pages={m.pages}
          spreads={spreads}
          current={spreadIndex}
          onPick={(p) => {
            go(p);
            setGridOpen(false);
          }}
          onClose={() => setGridOpen(false)}
        />
      )}

      {pageNumbers === "bar" && (
      <footer className={styles.bottom}>
        <span className={styles.mono}>{label}</span>
        <input
          type="range"
          min={0}
          max={spreads.length - 1}
          value={spreadIndex}
          onChange={(e) => go(spreads[Number(e.target.value)][0])}
          aria-label="Go to page"
          className={styles.slider}
        />
        <span className={styles.mono}>{pageCount}</span>
      </footer>
      )}

      {overlay?.kind === "images" && (
        <ImageLightbox
          images={overlay.images}
          start={overlay.index}
          onClose={() => setOverlay(null)}
        />
      )}
      {(overlay?.kind === "video" || overlay?.kind === "external") && (
        <Lightbox
          onClose={() => setOverlay(null)}
          maxWidth={overlay.kind === "external" ? overlay.maxWidth : undefined}
          maxHeight={
            overlay.kind === "external" ? overlay.maxHeight : undefined
          }
        >
          {overlay.kind === "video" ? (
            overlay.src.kind === "iframe" ? (
              <iframe
                src={overlay.src.src}
                title="Video"
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <video src={overlay.src.src} controls autoPlay playsInline />
            )
          ) : (
            <iframe
              src={overlay.url}
              title="External content"
              sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
            />
          )}
        </Lightbox>
      )}
    </div>
  );
}
