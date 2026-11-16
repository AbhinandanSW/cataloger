"use client";

import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { UnlockForm } from "@/components/UnlockForm/UnlockForm";
import { RAIL_ICONS } from "@/components/ViewerSettingsForm/ViewerSettingsForm";
import { useCustomScript } from "@/hooks/useCustomScript";
import { useElementSize } from "@/hooks/useElementSize";
import {
  VIEWER_CHUNK_SIZE,
  type ProductCard,
  type ViewerAsset,
  type ViewerManifest,
  type ViewerPage,
  type ViewerPageMeta,
  type ViewerPagesChunk,
} from "@/types/api";
import type { AnalyticsEventType } from "@/types/enums";
import type { Hotspot, HotspotAction } from "@/types/overlay";
import { resolveSidebar } from "@/types/settings";
import { API_BASE, apiFetch, ApiRequestError } from "@/utils/apiClient";
import { formatPrice } from "@/utils/format";
import { fitSpreadHeight, spreadLabel, toSpreads } from "@/utils/geometry";
import { videoEmbedUrl } from "@/utils/hotspots";
import styles from "./FlipbookViewer.module.css";

type Props = {
  ws: string;
  slug: string;
  preview?: boolean;
  /** Chrome-less mode for iframes on customer sites. */
  embed?: boolean;
  initialPage?: number;
};

type Panel =
  "contents" | "pages" | "products" | "search" | "saved" | "cart" | null;
const PANEL_TITLES: Record<Exclude<Panel, null>, string> = {
  contents: "Contents",
  pages: "Pages",
  products: "Products on these pages",
  search: "Search",
  saved: "Saved",
  cart: "Cart",
};
type Overlay =
  | { kind: "products"; skus: string[]; hotspot: Hotspot }
  | { kind: "video"; src: { kind: "iframe" | "video"; src: string } }
  | { kind: "external"; url: string; maxWidth?: number; maxHeight?: number }
  | { kind: "images"; images: { url: string; alt: string }[]; index: number }
  | null;

type SavedItem = {
  sku: string;
  title: string;
  image?: string;
  url?: string | null;
};
type CartItem = {
  sku: string;
  title: string;
  image?: string;
  url?: string | null;
  price: number | null;
  currency: string;
  qty: number;
};

// ---------------------------------------------------------------------------

export function FlipbookViewer({
  ws,
  slug,
  preview = false,
  embed = false,
  initialPage = 1,
}: Props) {
  const manifest = useQuery({
    queryKey: ["viewer", ws, slug, preview],
    queryFn: () =>
      apiFetch<ViewerManifest>(
        `/v/${ws}/${slug}/manifest${preview ? "?preview=1" : ""}`,
      ),
    retry: false,
    staleTime: 60_000,
  });

  if (manifest.isPending) return <div className={styles.message}>Loading…</div>;
  if (
    manifest.error instanceof ApiRequestError &&
    manifest.error.code === "password_required"
  ) {
    const d = (manifest.error.details ?? {}) as {
      name?: string;
      workspace?: string;
    };
    return (
      <UnlockForm
        ws={ws}
        slug={slug}
        name={d.name}
        workspace={d.workspace}
        onUnlocked={() => void manifest.refetch()}
      />
    );
  }
  if (manifest.error || !manifest.data) {
    const notFound =
      manifest.error instanceof ApiRequestError &&
      manifest.error.status === 404;
    return (
      <div className={styles.message}>
        <h1>
          {notFound
            ? "This publication is not available"
            : "Something went wrong"}
        </h1>
        <p>
          {notFound
            ? "It may be unpublished, or the link is wrong."
            : "Please reload the page."}
        </p>
      </div>
    );
  }
  if (manifest.data.pages.length === 0)
    return (
      <div className={styles.message}>This publication has no pages yet.</div>
    );
  return <Reader m={manifest.data} embed={embed} initialPage={initialPage} />;
}

// ---------------------------------------------------------------------------

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

/** Loads Google's gtag.js once for a GA4 measurement ID (set in Settings > Viewer). */
function useGoogleAnalytics(
  measurementId: string | undefined,
  enabled: boolean,
) {
  useEffect(() => {
    if (!enabled || !measurementId || !/^G-[A-Z0-9]{4,16}$/.test(measurementId))
      return;
    const w = window as GtagWindow;
    if (!w.gtag) {
      w.dataLayer = w.dataLayer ?? [];
      // gtag.js reads the arguments object itself, as Google's snippet does.
      w.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
      document.head.appendChild(script);
    }
    // Page views are sent per page turn below, not per load.
    w.gtag("config", measurementId, { send_page_view: false });
  }, [measurementId, enabled]);
}

const GA_EVENT_NAMES: Record<AnalyticsEventType, string> = {
  view: "flipbook_open",
  page: "flipbook_page_view",
  hotspot: "flipbook_hotspot_click",
  product: "flipbook_product_view",
  cta: "flipbook_shop_click",
};

function useAnalytics(
  publicationId: string,
  enabled: boolean,
  ga?: { measurementId?: string; publicationName: string },
) {
  const queue = useRef<
    {
      type: AnalyticsEventType;
      page?: number;
      hotspotId?: string;
      sku?: string;
    }[]
  >([]);
  const sessionId = useMemo(() => {
    try {
      const existing = sessionStorage.getItem("fb_sid");
      if (existing) return existing;
      const id = crypto.randomUUID();
      sessionStorage.setItem("fb_sid", id);
      return id;
    } catch {
      return crypto.randomUUID();
    }
  }, []);

  const flush = useCallback(() => {
    if (!enabled || queue.current.length === 0) return;
    const body = JSON.stringify({
      publicationId,
      sessionId,
      events: queue.current.splice(0, 50),
    });
    const url = API_BASE + "/v/events";
    if (
      !navigator.sendBeacon?.(
        url,
        new Blob([body], { type: "application/json" }),
      )
    ) {
      fetch(url, {
        method: "POST",
        body,
        headers: { "Content-Type": "application/json" },
        keepalive: true,
      }).catch(() => {});
    }
  }, [enabled, publicationId, sessionId]);

  useEffect(() => {
    const t = setInterval(flush, 5000);
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  useGoogleAnalytics(ga?.measurementId, enabled);
  const gaName = ga?.measurementId ? ga.publicationName : null;

  return useCallback(
    (e: (typeof queue.current)[number]) => {
      if (!enabled) return;
      queue.current.push(e);
      const gtag = (window as GtagWindow).gtag;
      if (gaName && gtag) {
        gtag("event", GA_EVENT_NAMES[e.type], {
          publication_name: gaName,
          publication_id: publicationId,
          ...(e.page != null ? { page_number: e.page } : {}),
          ...(e.sku ? { item_id: e.sku } : {}),
        });
      }
    },
    [enabled, gaName, publicationId],
  );
}

type Assets = Record<string, ViewerAsset>;

/**
 * Full pages (images + hotspots) for the given page numbers, fetched in chunks of
 * VIEWER_CHUNK_SIZE and kept in the query cache, so a 1,000-page catalog only downloads
 * what the reader looks at (plus the spreads around it).
 */
function usePageChunks(m: ViewerManifest, wanted: number[]) {
  const count = m.pages.length;
  const chunks = [
    ...new Set(
      wanted
        .filter((p) => p >= 1 && p <= count)
        .map((p) => Math.floor((p - 1) / VIEWER_CHUNK_SIZE)),
    ),
  ].sort((a, b) => a - b);
  const draft = m.version === null;
  return useQueries({
    queries: chunks.map((c) => ({
      queryKey: [
        "viewer-chunk",
        m.workspace.slug,
        m.publication.slug,
        m.version ?? "draft",
        c,
      ],
      queryFn: () =>
        apiFetch<ViewerPagesChunk>(
          `/v/${m.workspace.slug}/${m.publication.slug}/pages?from=${c * VIEWER_CHUNK_SIZE + 1}&count=${VIEWER_CHUNK_SIZE}${draft ? "&preview=1" : `&v=${m.version}`}`,
        ),
      staleTime: draft ? 30_000 : Infinity,
      gcTime: 10 * 60_000,
    })),
    combine: (results) => {
      const pages = new Map<number, ViewerPage>();
      const assets: Assets = {};
      for (const r of results) {
        for (const p of r.data?.pages ?? []) pages.set(p.pageNumber, p);
        Object.assign(assets, r.data?.assets);
      }
      return {
        pages,
        assets,
        error: results.find((r) => r.error)?.error ?? null,
      };
    },
  });
}

function Reader({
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
  const spread = spreads[spreadIndex] ?? [1];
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
  const [cart, setCart] = useCart(m.publication.id);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  const [direction, setDirection] = useState<1 | -1>(1);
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
      setDirection(t >= page ? 1 : -1);
      setPage(t);
    },
    [page, pageCount],
  );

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
  const cartQty = cart.reduce((n, c) => n + c.qty, 0);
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
      addToCart(p, m.settings.currency ?? "EUR");
    } catch {
      setToast("Could not add to cart. Check your connection.");
    }
  }
  const qtyOf = (sku: string) => cart.find((c) => c.sku === sku)?.qty ?? 0;
  function setQty(sku: string, qty: number) {
    setCart(
      qty <= 0
        ? cart.filter((c) => c.sku !== sku)
        : cart.map((c) => (c.sku === sku ? { ...c, qty } : c)),
    );
  }
  function addToCart(p: ProductCard, fallbackCurrency: string) {
    const onSale =
      p.salePrice != null && p.price != null && p.salePrice < p.price;
    const price = onSale ? p.salePrice : p.price;
    const existing = cart.find((c) => c.sku === p.sku);
    setCart(
      existing
        ? cart.map((c) => (c.sku === p.sku ? { ...c, qty: c.qty + 1 } : c))
        : [
            ...cart,
            {
              sku: p.sku,
              title: p.title,
              image: p.images[0],
              url: p.url,
              price: price ?? null,
              currency: p.currency || fallbackCurrency,
              qty: 1,
            },
          ],
    );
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
        if (overlay) setOverlay(null);
        else setPanel(null);
      }
      if (overlay) return;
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
  }, [go, overlay, pageCount, spreadIndex, spreads]);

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
  const height = fitSpreadHeight(metas, box, narrow ? 16 : 56, 120);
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
            <span className={styles.pageInfo}>
              Page {label} of {pageCount}
            </span>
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
                      badge={(builtInCart ? cartQty : cartCount) || undefined}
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
                  qtyOf={qtyOf}
                  onSetQty={setQty}
                  onOpen={(item) => {
                    setOverlay({
                      kind: "products",
                      skus: [item.sku],
                      hotspot: item.hotspot,
                    });
                    if (narrow) setPanel(null);
                  }}
                  onAdd={
                    builtInCart
                      ? (p) => addToCart(p, m.settings.currency ?? "EUR")
                      : undefined
                  }
                />
              )}
              {panel === "cart" && (
                <CartPanel items={cart} onChange={setCart} onToast={setToast} />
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
          <div
            key={spreadIndex}
            className={`${styles.spread} ${direction > 0 ? styles.inNext : styles.inPrev}`}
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
                qtyOf={qtyOf}
                onSetQty={setQty}
              />
            ))}
          </div>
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
            onAdd={
              builtInCart
                ? (p) => addToCart(p, m.settings.currency ?? "EUR")
                : undefined
            }
            qtyOf={qtyOf}
            onSetQty={setQty}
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

// ---------------------------------------------------------------------------

function PageView({
  meta,
  page,
  failed,
  height,
  assets,
  onSlide,
  onAction,
  onQuickAdd,
  qtyOf,
  onSetQty,
}: {
  meta: ViewerPageMeta;
  /** Undefined while its chunk is loading: the thumbnail stands in, without hotspots. */
  page: ViewerPage | undefined;
  failed: boolean;
  height: number;
  assets: Assets;
  onSlide: (hotspotId: string, index: number) => void;
  onAction: (
    h: Hotspot,
  ) => void; /** Product hotspots with quickAdd: the small "Add to cart" button. */
  onQuickAdd?: (h: Hotspot) => void;
  qtyOf?: (sku: string) => number;
  onSetQty?: (sku: string, qty: number) => void;
}) {
  const width = (height * meta.width) / meta.height;
  const [inlineVideo, setInlineVideo] = useState<string | null>(null);
  const src = page
    ? height > 1100
      ? page.images.xl
      : height > 700
        ? page.images.lg
        : page.images.md
    : meta.thumb;

  return (
    <div className={styles.page} style={{ width, height }}>
      {/* The thumbnail is already cached (manifest), so something shows at once; the sharp image replaces it. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- page images are pre-sized WebP from our API */}
      <img
        src={src}
        alt={`Page ${meta.pageNumber}`}
        draggable={false}
        className={page ? undefined : styles.pageLoading}
      />
      {!page && failed && (
        <span className={styles.pageError}>
          Could not load this page. Check your connection.
        </span>
      )}
      {(page?.overlays.items ?? [])
        .filter((h) => h.shape.kind === "rect")
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((h) => {
          const s = h.shape as Extract<Hotspot["shape"], { kind: "rect" }>;
          const icon = h.style?.icon ?? "pulse";
          const label = h.label ?? defaultLabel(h);
          const isInlineVideo =
            h.action.type === "video" &&
            h.action.display === "inline" &&
            inlineVideo === h.id;
          const embed =
            isInlineVideo && h.action.type === "video"
              ? h.action.source === "upload"
                ? uploadedVideo(assets, h.action.assetId)
                : videoEmbedUrl(h.action.url ?? "", true)
              : null;
          // Images and slideshows drawn on the page (the button stays on top for clicks).
          const embeddedImage =
            h.action.type === "image" && h.action.display !== "click"
              ? assets[h.action.assetId]
              : undefined;
          const slides =
            h.action.type === "slideshow"
              ? h.action.assetIds.flatMap((id) =>
                  assets[id]?.kind === "image" ? [assets[id].url] : [],
                )
              : [];
          const clickable = !(
            h.action.type === "image" && h.action.display === "embed"
          );
          return (
            <div
              key={h.id}
              className={`${styles.hs} ${icon === "hidden" ? styles.hsHidden : ""}`}
              style={{
                left: `${s.x * 100}%`,
                top: `${s.y * 100}%`,
                width: `${s.w * 100}%`,
                height: `${s.h * 100}%`,
                zIndex: 1 + h.zIndex,
              }}
            >
              {embed ? (
                embed.kind === "iframe" ? (
                  <iframe
                    src={embed.src}
                    title={label}
                    allow="autoplay; fullscreen"
                    allowFullScreen
                    className={styles.inlineMedia}
                  />
                ) : (
                  <video
                    src={embed.src}
                    autoPlay
                    muted
                    controls
                    playsInline
                    className={styles.inlineMedia}
                  />
                )
              ) : (
                <>
                  {embeddedImage && (
                    // eslint-disable-next-line @next/next/no-img-element -- media library image
                    <img
                      className={styles.inlineMedia}
                      src={embeddedImage.url}
                      alt={h.action.type === "image" ? h.action.alt : ""}
                      draggable={false}
                    />
                  )}
                  {slides.length > 0 && h.action.type === "slideshow" && (
                    <Slideshow
                      urls={slides}
                      intervalMs={h.action.intervalMs}
                      label={label}
                      onSlide={(i) => onSlide(h.id, i)}
                    />
                  )}
                  {clickable && (
                    <button
                      type="button"
                      className={`${styles.hsBtn} ${embeddedImage || slides.length ? styles.hsOverMedia : ""}`}
                      aria-label={label}
                      title={label}
                      onClick={() => {
                        if (
                          h.action.type === "video" &&
                          h.action.display === "inline"
                        )
                          setInlineVideo(h.id);
                        else onAction(h);
                      }}
                    >
                      {icon === "pulse" && !slides.length && !embeddedImage && (
                        <span className={styles.dot}>{markerGlyph(h)}</span>
                      )}
                      {icon === "tag" && (
                        <span className={styles.tag}>{label}</span>
                      )}
                    </button>
                  )}{" "}
                  {onQuickAdd &&
                    h.action.type === "product" &&
                    h.action.quickAdd &&
                    (() => {
                      const sku = h.action.skus[0];
                      const qty = qtyOf?.(sku) ?? 0;
                      return qty > 0 && onSetQty ? (
                        <span
                          className={styles.quickStepper}
                          role="group"
                          aria-label={`${label} in cart`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onSetQty(sku, qty - 1)}
                            aria-label={
                              qty === 1 ? "Remove from cart" : "One less"
                            }
                          >
                            −
                          </button>
                          <span>{qty}</span>
                          <button
                            type="button"
                            onClick={() => onQuickAdd(h)}
                            aria-label="One more"
                          >
                            +
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={styles.quickAdd}
                          aria-label={`Add ${label} to cart`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickAdd(h);
                          }}
                        >
                          + Add to cart
                        </button>
                      );
                    })()}
                </>
              )}
            </div>
          );
        })}
    </div>
  );
}

/** An uploaded MP4 from the media library as a playable source. */
function uploadedVideo(
  assets: Assets,
  assetId: string | undefined,
): { kind: "video"; src: string } | null {
  const asset = assetId ? assets[assetId] : undefined;
  return asset?.kind === "video" ? { kind: "video", src: asset.url } : null;
}

/** Cross-fading images inside a hotspot; pauses on hover, honours reduced motion. */
function Slideshow({
  urls,
  intervalMs,
  label,
  onSlide,
}: {
  urls: string[];
  intervalMs: number;
  label: string;
  onSlide: (i: number) => void;
}) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (
      urls.length < 2 ||
      paused ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const t = setInterval(() => setI((n) => (n + 1) % urls.length), intervalMs);
    return () => clearInterval(t);
  }, [urls.length, intervalMs, paused]);
  useEffect(() => {
    onSlide(i);
  }, [i, onSlide]);
  return (
    <div
      className={styles.slideshow}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      aria-label={label}
      role="img"
    >
      {urls.map((u, n) => (
        // eslint-disable-next-line @next/next/no-img-element -- media library image
        <img
          key={u + n}
          src={u}
          alt=""
          className={n === i ? styles.slideOn : undefined}
          draggable={false}
          loading={n === 0 ? "eager" : "lazy"}
        />
      ))}
      {urls.length > 1 && (
        <span className={styles.slideDots} aria-hidden="true">
          {urls.map((_, n) => (
            <i key={n} className={n === i ? styles.dotOn : undefined} />
          ))}
        </span>
      )}
    </div>
  );
}

/** Full-screen image viewer with previous / next (arrow keys too). */
function ImageLightbox({
  images,
  start,
  onClose,
}: {
  images: { url: string; alt: string }[];
  start: number;
  onClose: () => void;
}) {
  const [i, setI] = useState(Math.min(start, images.length - 1));
  const many = images.length > 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((n) => (n + 1) % images.length);
      if (e.key === "ArrowLeft")
        setI((n) => (n - 1 + images.length) % images.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [images.length]);
  return (
    <div
      className={styles.imageBox}
      role="dialog"
      aria-modal="true"
      aria-label="Image"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- media library image */}
      <img src={images[i].url} alt={images[i].alt} />
      <button
        type="button"
        className={styles.imageClose}
        onClick={onClose}
        aria-label="Close"
      >
        ×
      </button>
      {many && (
        <>
          <button
            type="button"
            className={`${styles.imageNav} ${styles.imagePrev}`}
            onClick={() => setI((i - 1 + images.length) % images.length)}
            aria-label="Previous image"
          >
            ‹
          </button>
          <button
            type="button"
            className={`${styles.imageNav} ${styles.imageNext}`}
            onClick={() => setI((i + 1) % images.length)}
            aria-label="Next image"
          >
            ›
          </button>
          <span className={styles.imageCount}>
            {i + 1} / {images.length}
          </span>
        </>
      )}
    </div>
  );
}

const markerGlyph = (h: Hotspot) =>
  h.action.type === "video"
    ? "▶"
    : h.action.type === "link" || h.action.type === "external"
      ? "↗"
      : h.action.type === "page"
        ? "→"
        : "+";

function defaultLabel(h: Hotspot) {
  switch (h.action.type) {
    case "product":
      return "View product";
    case "video":
      return "Play video";
    case "page":
      return `Go to page ${h.action.page}`;
    case "link":
      return "Open link";
    default:
      return "Open";
  }
}

function RailButton({
  label,
  icon,
  on,
  onClick,
  badge,
}: {
  label: string;
  icon: string;
  on: boolean;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <button
      type="button"
      className={`${styles.railBtn} ${on ? styles.railOn : ""}`}
      aria-pressed={on}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={icon} />
      </svg>
      <span>{label}</span>
      {badge ? <em className={styles.badge}>{badge}</em> : null}
    </button>
  );
}

function ShareButton() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={styles.railBtn}
      onClick={async () => {
        const url = window.location.href.replace(/[?&]preview=1/, "");
        try {
          if (navigator.share)
            await navigator.share({ url, title: document.title });
          else {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        } catch {}
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
      </svg>
      <span>{copied ? "Copied" : "Share"}</span>
    </button>
  );
}

const THUMB_H = 72;

function PagesPanel({
  pages,
  spreads,
  current,
  onPick,
}: {
  pages: ViewerPageMeta[];
  spreads: number[][];
  current: number;
  onPick: (page: number) => void;
}) {
  return (
    <div className={styles.thumbGrid}>
      {spreads.map((s, i) => (
        <button
          key={i}
          type="button"
          className={`${styles.thumb} ${i === current ? styles.thumbOn : ""}`}
          onClick={() => onPick(s[0])}
        >
          <span className={styles.thumbImgs}>
            {s.map((n) => {
              // Sized before it loads: a lazy image with no width counts as off-screen and never loads.
              const p = pages[n - 1];
              const w = Math.round((THUMB_H * p.width) / p.height);
              return (
                // eslint-disable-next-line @next/next/no-img-element -- thumbnails from our API
                <img
                  key={n}
                  src={p.thumb}
                  alt={`Page ${n}`}
                  loading="lazy"
                  width={w}
                  height={THUMB_H}
                  style={{ width: w }}
                />
              );
            })}
          </span>
          <small>{s.join("–")}</small>
        </button>
      ))}
    </div>
  );
}

/** Table of contents; the entry for the page on screen is highlighted. */
function ContentsPanel({
  toc,
  current,
  onPick,
}: {
  toc: ViewerManifest["toc"];
  current: number[];
  onPick: (page: number) => void;
}) {
  // The last entry that starts on or before the current spread is "where you are".
  const here = toc.reduce<string | null>(
    (acc, e) => (e.page <= Math.max(...current) ? e.id : acc),
    null,
  );
  return (
    <nav aria-label="Contents">
      <ol className={styles.toc}>
        {toc.map((e) => (
          <li key={e.id} style={{ paddingLeft: e.level * 14 }}>
            <button
              type="button"
              className={e.id === here ? styles.tocOn : undefined}
              aria-current={e.id === here ? "location" : undefined}
              onClick={() => onPick(e.page)}
            >
              <span className={e.level === 0 ? styles.tocChapter : undefined}>
                {e.title}
              </span>
              <small>{e.page}</small>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function SearchPanel({
  ws,
  slug,
  onPick,
}: {
  ws: string;
  slug: string;
  onPick: (page: number) => void;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const results = useQuery({
    queryKey: ["viewer-search", ws, slug, term],
    queryFn: () =>
      apiFetch<{ pageNumber: number; snippet: string }[]>(
        `/v/${ws}/${slug}/search?q=${encodeURIComponent(term)}`,
      ),
    enabled: term.length >= 2,
  });
  return (
    <div className={styles.searchPanel}>
      <input
        type="search"
        autoFocus
        placeholder="Search this publication"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search"
      />
      {term.length >= 2 && results.data?.length === 0 && (
        <p className={styles.muted}>No results for “{term}”.</p>
      )}
      <ul>
        {results.data?.map((r) => (
          <li key={r.pageNumber}>
            <button type="button" onClick={() => onPick(r.pageNumber)}>
              <b>Page {r.pageNumber}</b>
              <span>{r.snippet}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SavedPanel({
  items,
  onRemove,
}: {
  items: SavedItem[];
  onRemove: (sku: string) => void;
}) {
  if (items.length === 0)
    return <p className={styles.muted}>Tap ♡ on a product to save it here.</p>;
  return (
    <ul className={styles.savedList}>
      {items.map((s) => (
        <li key={s.sku}>
          {s.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
            <img src={s.image} alt="" />
          ) : (
            <span className={styles.noImg} />
          )}
          <span>
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            ) : (
              s.title
            )}
            <small>{s.sku}</small>
          </span>
          <button
            type="button"
            onClick={() => onRemove(s.sku)}
            aria-label={`Remove ${s.title}`}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Favourites kept in this browser only. */
function useSaved(
  publicationId: string,
): [SavedItem[], (v: SavedItem[]) => void] {
  const key = `fb_saved_${publicationId}`;
  const [items, setItems] = useState<SavedItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      return [];
    }
  });
  const set = (v: SavedItem[]) => {
    setItems(v);
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {}
  };
  return [items, set];
}

type OnScreenProduct = { sku: string; page: number; hotspot: Hotspot };

/** Stock badge from the feed's availability text. */
function stockOf(p: ProductCard): {
  label: string;
  tone: "stockIn" | "stockLow" | "stockOut";
} {
  const a = (p.availability ?? "").toLowerCase();
  if (/out|sold/.test(a)) return { label: "Out of stock", tone: "stockOut" };
  if (/low|few|limited|preorder|backorder/.test(a))
    return {
      label: a.includes("pre") ? "Pre-order" : "Low stock",
      tone: "stockLow",
    };
  return { label: "In stock", tone: "stockIn" };
}

/** "Add to cart", or − qty + once the product is in the cart; disabled when out of stock. */
function CartControl({
  product,
  qty,
  onAdd,
  onSetQty,
  size = "md",
}: {
  product: ProductCard;
  qty: number;
  onAdd: () => void;
  onSetQty: (qty: number) => void;
  size?: "sm" | "md";
}) {
  const out = stockOf(product).tone === "stockOut";
  if (qty > 0) {
    return (
      <span
        className={`${styles.stepper} ${size === "sm" ? styles.stepperSm : ""}`}
        role="group"
        aria-label={`${product.title} in cart`}
      >
        <button
          type="button"
          onClick={() => onSetQty(qty - 1)}
          aria-label={qty === 1 ? "Remove from cart" : "One less"}
        >
          {qty === 1 ? "🗑" : "−"}
        </button>
        <span aria-live="polite">{qty} in cart</span>
        <button
          type="button"
          onClick={() => onSetQty(qty + 1)}
          aria-label="One more"
          disabled={out}
        >
          +
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`${styles.addBtn} ${size === "sm" ? styles.addBtnSm : ""}`}
      onClick={onAdd}
      disabled={out}
    >
      {out ? "Out of stock" : "Add to cart"}
    </button>
  );
}

/** Products with hotspots on the pages on screen, with live price and a quick add to cart. */
function ProductsOnPagePanel({
  publicationId,
  currency,
  items,
  qtyOf,
  onSetQty,
  onOpen,
  onAdd,
}: {
  publicationId: string;
  currency: string;
  items: OnScreenProduct[];
  qtyOf: (sku: string) => number;
  onSetQty: (sku: string, qty: number) => void;
  onOpen: (item: OnScreenProduct) => void;
  onAdd?: (p: ProductCard) => void;
}) {
  const skus = items.map((i) => i.sku);
  const products = useQuery({
    queryKey: ["products", publicationId, skus],
    queryFn: () =>
      apiFetch<ProductCard[]>("/v/products/resolve", {
        method: "POST",
        body: { publicationId, skus },
      }),
    enabled: skus.length > 0,
  });
  if (items.length === 0)
    return (
      <p className={styles.muted}>
        No product hotspots on these pages. Turn the page to see more.
      </p>
    );
  const found = new Map((products.data ?? []).map((p) => [p.sku, p]));
  return (
    <ul className={styles.cardList}>
      {items.map((item) => {
        const p = found.get(item.sku);
        const onSale =
          !!p &&
          p.salePrice != null &&
          p.price != null &&
          p.salePrice < p.price;
        const stock = p ? stockOf(p) : null;
        return (
          <li key={item.sku} className={styles.pCard}>
            <button
              type="button"
              className={styles.pCardMain}
              onClick={() => onOpen(item)}
              aria-label={`View ${p?.title ?? item.sku}`}
            >
              <span className={styles.pCardImg}>
                {p?.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
                  <img src={p.images[0]} alt="" />
                ) : null}
                <span className={styles.pagePill}>p. {item.page}</span>
              </span>
              <span className={styles.pCardInfo}>
                <b className={styles.pCardTitle}>
                  {p?.title ?? (products.isPending ? "Loading…" : item.sku)}
                </b>
                {p ? (
                  <span className={styles.pCardPrice}>
                    <b className={onSale ? styles.sale : undefined}>
                      {formatPrice(
                        onSale ? p.salePrice : p.price,
                        p.currency || currency,
                      )}
                    </b>
                    {onSale && (
                      <s>{formatPrice(p.price, p.currency || currency)}</s>
                    )}
                  </span>
                ) : (
                  !products.isPending && (
                    <small className={styles.muted}>
                      Not in the product feed
                    </small>
                  )
                )}
                {stock && (
                  <span className={`${styles.stock} ${styles[stock.tone]}`}>
                    {stock.label}
                  </span>
                )}
              </span>
            </button>
            {onAdd && p && (
              <CartControl
                product={p}
                qty={qtyOf(item.sku)}
                onAdd={() => onAdd(p)}
                onSetQty={(n) => onSetQty(item.sku, n)}
                size="sm"
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The built-in cart (this browser only), with a demo checkout. */
function CartPanel({
  items,
  onChange,
  onToast,
}: {
  items: CartItem[];
  onChange: (v: CartItem[]) => void;
  onToast: (t: string) => void;
}) {
  const [step, setStep] = useState<"cart" | "review" | "done">("cart");
  if (step === "done") {
    return (
      <div className={styles.cartDone}>
        <b>Order placed (demo)</b>
        <p className={styles.muted}>
          In a live setup this step hands the cart to the shop&apos;s own
          checkout.
        </p>
        <button
          type="button"
          className={styles.cta}
          onClick={() => setStep("cart")}
        >
          Continue browsing
        </button>
      </div>
    );
  }
  if (items.length === 0)
    return (
      <p className={styles.muted}>
        Your cart is empty. Open a product and choose Add to cart.
      </p>
    );
  const currency = items[0].currency;
  const total = items.reduce((n, c) => n + (c.price ?? 0) * c.qty, 0);
  const setQty = (sku: string, qty: number) =>
    onChange(
      qty <= 0
        ? items.filter((c) => c.sku !== sku)
        : items.map((c) => (c.sku === sku ? { ...c, qty } : c)),
    );
  return (
    <div className={styles.cart}>
      <ul className={styles.cartList}>
        {items.map((c) => (
          <li key={c.sku}>
            {c.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
              <img src={c.image} alt="" />
            ) : (
              <span className={styles.noImg} />
            )}
            <span className={styles.cartInfo}>
              <b>{c.title}</b>
              <small>{formatPrice(c.price, c.currency)}</small>
              {step === "cart" ? (
                <span
                  className={styles.qty}
                  role="group"
                  aria-label={`Quantity of ${c.title}`}
                >
                  <button
                    type="button"
                    onClick={() => setQty(c.sku, c.qty - 1)}
                    aria-label="One less"
                  >
                    −
                  </button>
                  <span>{c.qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty(c.sku, c.qty + 1)}
                    aria-label="One more"
                  >
                    +
                  </button>
                </span>
              ) : (
                <small>× {c.qty}</small>
              )}
            </span>
            <b className={styles.lineTotal}>
              {formatPrice((c.price ?? 0) * c.qty, c.currency)}
            </b>
          </li>
        ))}
      </ul>
      <div className={styles.cartTotal}>
        <span>Total</span>
        <b>{formatPrice(total, currency)}</b>
      </div>
      {step === "cart" ? (
        <>
          <button
            type="button"
            className={styles.cta}
            onClick={() => setStep("review")}
          >
            Checkout
          </button>
          <button
            type="button"
            className={styles.linkBtn}
            onClick={() => onChange([])}
          >
            Empty cart
          </button>
        </>
      ) : (
        <>
          <p className={styles.muted}>
            Demo checkout: nothing is charged or sent.
          </p>
          <button
            type="button"
            className={styles.cta}
            onClick={() => {
              onChange([]);
              setStep("done");
              onToast("Order placed (demo)");
            }}
          >
            Place order
          </button>
          <button
            type="button"
            className={styles.linkBtn}
            onClick={() => setStep("cart")}
          >
            Back to cart
          </button>
        </>
      )}
    </div>
  );
}

/** Cart kept in this browser only, per publication. */
function useCart(publicationId: string): [CartItem[], (v: CartItem[]) => void] {
  const key = `fb_cart_${publicationId}`;
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      return [];
    }
  });
  const set = (v: CartItem[]) => {
    setItems(v);
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {}
  };
  return [items, set];
}

function ProductPanel({
  publicationId,
  currency,
  skus,
  variant,
  saved,
  onSave,
  onAdd,
  qtyOf,
  onSetQty,
  onOpenCart,
  onClose,
  onTrack,
}: {
  publicationId: string;
  currency: string;
  skus: string[];
  /** side: panel beside the pages · modal: large view over the catalog */
  variant: "side" | "modal";
  saved: SavedItem[];
  onSave: (item: SavedItem) => void;
  /** Built-in cart; absent when the workspace's custom code runs the cart. */
  onAdd?: (p: ProductCard) => void;
  qtyOf: (sku: string) => number;
  onSetQty: (sku: string, qty: number) => void;
  onOpenCart: () => void;
  onClose: () => void;
  onTrack: (sku: string, type: "product" | "cta") => void;
}) {
  const products = useQuery({
    queryKey: ["products", publicationId, skus],
    queryFn: () =>
      apiFetch<ProductCard[]>("/v/products/resolve", {
        method: "POST",
        body: { publicationId, skus },
      }),
  });

  useEffect(() => {
    skus.forEach((s) => onTrack(s, "product"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened hotspot
  }, [skus.join(",")]);
  const found = new Map((products.data ?? []).map((p) => [p.sku, p]));

  return (
    <>
      {variant === "modal" && (
        <button
          type="button"
          className={styles.productBackdrop}
          aria-label="Close"
          onClick={onClose}
        />
      )}
      <aside
        className={`${styles.productPanel} ${variant === "modal" ? styles.productModal : ""}`}
        aria-label="Products"
        role={variant === "modal" ? "dialog" : undefined}
      >
        <div className={styles.productHead}>
          <b>{skus.length > 1 ? `${skus.length} products` : "Product"}</b>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={styles.iconBtn}
          >
            ×
          </button>
        </div>
        {products.isPending && <p className={styles.muted}>Loading…</p>}
        <div className={styles.productList}>
          {skus.map((sku) => {
            const p = found.get(sku);
            const isSaved = saved.some((s) => s.sku === sku);
            if (!p) {
              return (
                <div key={sku} className={styles.product}>
                  <div className={styles.productImg} />
                  <h4>Product {sku}</h4>
                  <p className={styles.muted}>
                    Details appear here once the product feed is connected.
                  </p>
                </div>
              );
            }
            const onSale =
              p.salePrice != null && p.price != null && p.salePrice < p.price;
            return (
              <div key={sku} className={styles.product}>
                {p.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
                  <img
                    className={styles.productImg}
                    src={p.images[0]}
                    alt={p.title}
                  />
                ) : (
                  <div className={styles.productImg} />
                )}
                <h4>{p.title}</h4>
                <div className={styles.price}>
                  <b className={onSale ? styles.sale : ""}>
                    {formatPrice(
                      onSale ? p.salePrice : p.price,
                      p.currency || currency,
                    )}
                  </b>
                  {onSale && (
                    <s>{formatPrice(p.price, p.currency || currency)}</s>
                  )}
                  {p.availability && (
                    <span
                      className={`${styles.stock} ${styles[stockOf(p).tone]}`}
                    >
                      {stockOf(p).label}
                    </span>
                  )}
                </div>
                {p.description && (
                  <p className={styles.desc}>{p.description}</p>
                )}
                {onAdd && (
                  <div className={styles.cartRow}>
                    <CartControl
                      product={p}
                      qty={qtyOf(sku)}
                      onAdd={() => onAdd(p)}
                      onSetQty={(n) => onSetQty(sku, n)}
                    />
                    {qtyOf(sku) > 0 && (
                      <button
                        type="button"
                        className={styles.linkBtn}
                        onClick={onOpenCart}
                      >
                        View cart
                      </button>
                    )}
                  </div>
                )}
                {p.url && (
                  <a
                    className={onAdd ? styles.ctaSecondary : styles.cta}
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => onTrack(sku, "cta")}
                  >
                    View in shop
                  </a>
                )}
                <button
                  type="button"
                  className={styles.save}
                  aria-pressed={isSaved}
                  onClick={() =>
                    onSave({
                      sku,
                      title: p.title,
                      image: p.images[0],
                      url: p.url,
                    })
                  }
                >
                  {isSaved ? "♥ Saved" : "♡ Save"}
                </button>
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}

function Lightbox({
  children,
  onClose,
  maxWidth,
  maxHeight,
}: {
  children: ReactNode;
  onClose: () => void;
  maxWidth?: number;
  maxHeight?: number;
}) {
  return (
    <div
      className={styles.lightbox}
      role="dialog"
      aria-modal="true"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={styles.lightboxInner}
        style={{ maxWidth: maxWidth ?? 960, maxHeight: maxHeight ?? undefined }}
      >
        <button
          type="button"
          className={styles.lightboxClose}
          onClick={onClose}
          aria-label="Close"
        >
          ×
        </button>
        {children}
      </div>
    </div>
  );
}
