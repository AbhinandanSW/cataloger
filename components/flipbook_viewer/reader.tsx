"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/common/cn";
import { fit_spread_height, spread_label } from "@/common/geometry";
import { useCustomScript } from "@/hooks/use_custom_script";
import { useElementSize } from "@/hooks/use_element_size";
import type { ViewerManifest } from "@/types/api";
import { resolve_sidebar, resolve_toolbar } from "@/types/settings";
import { useHotspotActions } from "./hooks/use_hotspot_actions";
import { usePageChunks } from "./hooks/use_page_chunks";
import { usePageNavigation } from "./hooks/use_page_navigation";
import { useReaderAnalytics } from "./hooks/use_reader_analytics";
import { useCart, useSaved } from "./hooks/use_saved_and_cart";
import { ImageLightbox } from "./overlays/image_lightbox";
import { MediaLightbox } from "./overlays/media_lightbox";
import { PageGrid } from "./overlays/page_grid";
import { ProductPanel } from "./overlays/product_panel";
import { PageSlider } from "./page_slider";
import { PageTurn } from "./page_turn";
import { PageView } from "./page_view";
import { CartPanel } from "./panels/cart";
import { ContentsPanel } from "./panels/contents_panel";
import { PagesPanel } from "./panels/pages_panel";
import { ProductsOnPagePanel } from "./panels/products_on_page_panel";
import { SavedPanel } from "./panels/saved_panel";
import { SearchPanel } from "./panels/search_panel";
import { ReaderRail, ShowToolbarButton } from "./reader_rail";
import { SidePanel } from "./side_panel";
import { Stage } from "./stage";
import { TopBar } from "./top_bar";
import { PANEL_TITLES, type OnScreenProduct, type Overlay, type Panel } from "./types";

const PHONE_WIDTH = 760;
const TOAST_MS = 2200;

type ReaderProps = { manifest: ViewerManifest; embed: boolean; initialPage: number };

/** The docked toolbar comes first in this direction, so it lands on its edge. */
const BAR_DIRECTION = { left: "flex-row", right: "flex-row-reverse", top: "flex-col", bottom: "flex-col-reverse" } as const;

/** The reader: page state, the toolbar and its panels, the stage, and the overlays. */
export function Reader({ manifest, embed, initialPage }: ReaderProps) {
  const { publication, workspace, settings } = manifest;
  const page_count = manifest.pages.length;
  const is_preview = manifest.version === null;
  const currency = settings.currency ?? "EUR";
  const page_effect = settings.pageEffect ?? "slide";
  const page_numbers = settings.pageNumbers ?? "bar";
  const accent = settings.theme?.accentColor;
  const sidebar = resolve_sidebar(settings);
  const toolbar = resolve_toolbar(settings);
  const [toolbar_open, set_toolbar_open] = useState(toolbar.visibility !== "startHidden");
  const has_toolbar = sidebar.length > 0 && toolbar.visibility !== "hidden";
  /** Panels open on the toolbar's side: the right for a right bar, else the left. */
  const panel_side = toolbar.position === "right" ? "right" : "left";

  // ---- layout ----
  const [narrow, set_narrow] = useState(false);
  const [chosen_mode, set_chosen_mode] = useState<"single" | "double" | null>(null);
  const prefers_single = publication.layout === "single" || settings.defaultView === "single";
  const mode = chosen_mode ?? (narrow || prefers_single ? "single" : "double");

  useLayoutEffect(() => {
    const on_resize = () => set_narrow(window.innerWidth < PHONE_WIDTH);
    on_resize();
    window.addEventListener("resize", on_resize);
    return () => window.removeEventListener("resize", on_resize);
  }, []);

  // ---- pages ----
  const navigation = usePageNavigation(page_count, initialPage, mode, page_effect);
  const { spreads, spreadIndex: spread_index, spread, page, goTo: go_to } = navigation;
  const loaded = usePageChunks(manifest, navigation.nearbyPages);

  // ---- panels, overlays, toast ----
  const [panel, set_panel] = useState<Panel>(null);
  const [overlay, set_overlay] = useState<Overlay>(null);
  const [grid_open, set_grid_open] = useState(false);
  const [toast, set_toast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => set_toast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const toggle_panel = (next: Exclude<Panel, null>) => set_panel(panel === next ? null : next);
  /** On phones a panel covers the pages, so picking something in it closes it. */
  const pick_page = (target: number) => {
    go_to(target);
    if (narrow) set_panel(null);
  };

  // ---- shopping ----
  const [saved, set_saved] = useSaved(publication.id);
  const cart = useCart(publication.id, currency);

  // ---- analytics and the workspace's custom code (never in draft previews) ----
  const track = useReaderAnalytics(publication.id, !is_preview, { measurementId: settings.googleAnalyticsId, publicationName: publication.name });

  const script_info = useMemo(
    () => ({
      publication: { id: publication.id, slug: publication.slug, name: publication.name, pageCount: page_count },
      workspace: { slug: workspace.slug, name: workspace.name },
      platform: (narrow ? "mobile" : typeof window !== "undefined" && window.innerWidth < 1024 ? "tablet" : "desktop") as "desktop" | "tablet" | "mobile",
    }),
    [publication, workspace, page_count, narrow],
  );
  // Destructured: the reader only needs these values, and the hook result holds a ref.
  const { attachFrame, srcDoc: script_srcdoc, emit, cartCount: script_cart_count, productOverride: script_product_override } = useCustomScript(
    is_preview ? undefined : settings.codeInjection,
    script_info,
    {
      goToPage: go_to,
      openExternal: (url, options) => set_overlay({ kind: "external", url, maxWidth: options.width, maxHeight: options.height }),
    },
  );
  // Without custom code the reader runs its own cart.
  const built_in_cart = !script_srcdoc;

  const actions = useHotspotActions({
    publicationId: publication.id,
    assets: loaded.assets,
    page,
    track,
    emit,
    productOverride: script_product_override,
    cart: built_in_cart ? cart : null,
    goTo: go_to,
    openOverlay: set_overlay,
    toast: set_toast,
  });

  useEffect(() => {
    track({ type: "view" });
    emit("open", { publication: script_info.publication });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened publication
  }, [track]);

  // Each spread shown: analytics, custom code, and ?page= in the address so a reload stays here.
  const spread_key = spread.join("-");
  useEffect(() => {
    const pages_shown = spread_key.split("-").map(Number);
    pages_shown.forEach((shown) => track({ type: "page", page: shown }));
    emit("page", { pages: pages_shown });
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("page", String(pages_shown[0]));
      window.history.replaceState(null, "", url);
    } catch {
      // Some sandboxed iframes do not allow changing the address.
    }
  }, [spread_key, track, emit]);

  // ---- keyboard ----
  const { prev, next } = navigation;
  useEffect(() => {
    const on_key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest("input, textarea")) return;
      if (event.key === "Escape") {
        if (grid_open) set_grid_open(false);
        else if (overlay) set_overlay(null);
        else set_panel(null);
      }
      if (overlay || grid_open) return;
      if (event.key === "ArrowRight" || event.key === "PageDown") next();
      if (event.key === "ArrowLeft" || event.key === "PageUp") prev();
      if (event.key === "Home") go_to(1);
      if (event.key === "End") go_to(page_count);
    };
    window.addEventListener("keydown", on_key);
    return () => window.removeEventListener("keydown", on_key);
  }, [go_to, next, prev, overlay, grid_open, page_count]);

  // ---- what is on screen ----
  const stage = useRef<HTMLElement>(null);
  const stage_size = useElementSize(stage, { w: 900, h: 600 });
  const metas = spread.map((number) => manifest.pages[number - 1]).filter(Boolean);
  const padding = narrow ? 16 : 56;
  // "Under each page" needs a line below the pages.
  const height = Math.min(fit_spread_height(metas, stage_size, padding, 120), page_numbers === "onPage" ? Math.max(120, stage_size.h - padding - 28) : Infinity);
  // A real two-page turn needs two pages on both sides; otherwise the whole spread swings in.
  const book_turn = navigation.turn && navigation.turn.from.length === 2 && spread.length === 2 ? navigation.turn : null;
  const label = spread_label(spread);

  // Products with a hotspot on the pages on screen: the first hotspot per SKU, in page order.
  const products_on_screen: OnScreenProduct[] = [];
  for (const number of spread) {
    for (const hotspot of loaded.pages.get(number)?.overlays.items ?? []) {
      if (hotspot.action.type !== "product") continue;
      for (const sku of hotspot.action.skus) {
        if (!products_on_screen.some((item) => item.sku === sku)) products_on_screen.push({ sku, page: number, hotspot });
      }
    }
  }

  const theme = accent ? ({ "--color-reader-accent": accent, "--color-reader-accent-soft": `${accent}1f` } as CSSProperties) : undefined;

  return (
    <div style={theme} className="flex h-full flex-col overflow-hidden bg-reader-bg text-reader-ink scheme-light">
      {script_srcdoc && (
        // The custom code's sandbox: invisible and takes no space.
        <iframe
          ref={attachFrame}
          srcDoc={script_srcdoc}
          sandbox="allow-scripts"
          title="Custom code"
          aria-hidden="true"
          tabIndex={-1}
          className="invisible absolute size-0 border-0"
        />
      )}
      <title>{`${publication.name} · ${workspace.name}`}</title>

      {is_preview && <div className="bg-[#9a5c00] px-3 py-1.5 text-center text-xs text-white">Draft preview · readers see the last published version</div>}

      {!embed && (
        <TopBar
          workspaceName={workspace.name}
          publicationName={publication.name}
          pageInfo={page_numbers === "bar" || page_numbers === "top" ? `Page ${label} of ${page_count}` : undefined}
          mode={mode}
          canSwitchMode={!narrow}
          onMode={set_chosen_mode}
        />
      )}

      {/* The toolbar (Settings › Viewer › Toolbar): docked along an edge or floating over the pages. */}
      <div className={cn("relative flex min-h-0 flex-1", BAR_DIRECTION[toolbar.position])}>
        {has_toolbar && toolbar_open && toolbar.style === "docked" && (
          <ReaderRail
            items={sidebar}
            toolbar={toolbar}
            panel={panel}
            onPanel={toggle_panel}
            gridOpen={grid_open}
            onGrid={() => set_grid_open(true)}
            hasContents={manifest.toc.length > 0}
            canSearch={!is_preview}
            productCount={products_on_screen.length}
            savedCount={saved.length}
            cartCount={(built_in_cart ? cart.count : script_cart_count) ?? 0}
            onCart={() => (built_in_cart ? toggle_panel("cart") : emit("cart", {}))}
            onHide={toolbar.visibility === "always" ? undefined : () => set_toolbar_open(false)}
          />
        )}

        <div className="relative flex min-h-0 min-w-0 flex-1">
          {panel && panel_side === "left" && (
            <SidePanel title={PANEL_TITLES[panel]} narrow={narrow} side={panel_side} onClose={() => set_panel(null)}>
              {panel === "contents" && <ContentsPanel toc={manifest.toc} current={spread} onPick={pick_page} />}
              {panel === "pages" && <PagesPanel pages={manifest.pages} spreads={spreads} current={spread_index} onPick={pick_page} />}
              {panel === "search" && <SearchPanel ws={workspace.slug} slug={publication.slug} onPick={go_to} />}
              {panel === "saved" && <SavedPanel items={saved} onRemove={(sku) => set_saved(saved.filter((item) => item.sku !== sku))} />}
              {panel === "products" && (
                <ProductsOnPagePanel
                  publicationId={publication.id}
                  currency={currency}
                  items={products_on_screen}
                  qtyOf={cart.qtyOf}
                  onSetQty={cart.setQty}
                  onOpen={(item) => {
                    set_overlay({ kind: "products", skus: [item.sku], hotspot: item.hotspot });
                    if (narrow) set_panel(null);
                  }}
                  onAdd={built_in_cart ? actions.addToCart : undefined}
                />
              )}
              {panel === "cart" && (
                <CartPanel
                  publicationId={publication.id}
                  preview={is_preview}
                  ordersEnabled={settings.orders !== false}
                  items={cart.items}
                  onChange={cart.setItems}
                  onToast={set_toast}
                />
              )}
            </SidePanel>
          )}

          <Stage
            ref={stage}
            spreadKey={spread_index}
            effect={page_effect}
            direction={navigation.direction}
            pageTurnDrawn={Boolean(book_turn)}
            pageNumbers={page_numbers}
            pagesUnder={metas.map((meta) => ({ pageNumber: meta.pageNumber, width: (height * meta.width) / meta.height }))}
            counter={`${label} / ${page_count}`}
            canPrev={navigation.canPrev}
            canNext={navigation.canNext}
            onPrev={prev}
            onNext={next}
          >
            {metas.map((meta) => (
              <PageView
                key={meta.pageNumber}
                meta={meta}
                page={loaded.pages.get(meta.pageNumber)}
                failed={Boolean(loaded.error)}
                height={height}
                assets={loaded.assets}
                onSlide={actions.rememberSlide}
                onAction={(hotspot) => actions.runAction(hotspot, meta.pageNumber)}
                onQuickAdd={(hotspot) => void actions.quickAdd(hotspot, meta.pageNumber)}
                qtyOf={cart.qtyOf}
                onSetQty={cart.setQty}
              />
            ))}
            {book_turn && <PageTurn from={book_turn.from} to={spread} dir={book_turn.dir} height={height} metas={manifest.pages} loaded={loaded.pages} />}
          </Stage>

          {overlay?.kind === "products" && (
            <ProductPanel
              publicationId={publication.id}
              currency={currency}
              skus={overlay.skus}
              variant={overlay.hotspot.action.type === "product" && overlay.hotspot.action.open === "modal" ? "modal" : "side"}
              saved={saved}
              onSave={(item) => set_saved(saved.some((other) => other.sku === item.sku) ? saved.filter((other) => other.sku !== item.sku) : [...saved, item])}
              onAdd={built_in_cart ? actions.addToCart : undefined}
              qtyOf={cart.qtyOf}
              onSetQty={cart.setQty}
              onOpenCart={() => {
                set_overlay(null);
                set_panel("cart");
              }}
              onClose={() => set_overlay(null)}
              onTrack={(sku, type) => track({ type, sku, hotspotId: overlay.hotspot.id, page })}
            />
          )}
          {panel && panel_side === "right" && (
            <SidePanel title={PANEL_TITLES[panel]} narrow={narrow} side={panel_side} onClose={() => set_panel(null)}>
              {panel === "contents" && <ContentsPanel toc={manifest.toc} current={spread} onPick={pick_page} />}
              {panel === "pages" && <PagesPanel pages={manifest.pages} spreads={spreads} current={spread_index} onPick={pick_page} />}
              {panel === "search" && <SearchPanel ws={workspace.slug} slug={publication.slug} onPick={go_to} />}
              {panel === "saved" && <SavedPanel items={saved} onRemove={(sku) => set_saved(saved.filter((item) => item.sku !== sku))} />}
              {panel === "products" && (
                <ProductsOnPagePanel
                  publicationId={publication.id}
                  currency={currency}
                  items={products_on_screen}
                  qtyOf={cart.qtyOf}
                  onSetQty={cart.setQty}
                  onOpen={(item) => {
                    set_overlay({ kind: "products", skus: [item.sku], hotspot: item.hotspot });
                    if (narrow) set_panel(null);
                  }}
                  onAdd={built_in_cart ? actions.addToCart : undefined}
                />
              )}
              {panel === "cart" && (
                <CartPanel
                  publicationId={publication.id}
                  preview={is_preview}
                  ordersEnabled={settings.orders !== false}
                  items={cart.items}
                  onChange={cart.setItems}
                  onToast={set_toast}
                />
              )}
            </SidePanel>
          )}

          {has_toolbar && toolbar_open && toolbar.style === "floating" && (
              <ReaderRail
                items={sidebar}
                toolbar={toolbar}
                panel={panel}
                onPanel={toggle_panel}
                gridOpen={grid_open}
                onGrid={() => set_grid_open(true)}
                hasContents={manifest.toc.length > 0}
                canSearch={!is_preview}
                productCount={products_on_screen.length}
                savedCount={saved.length}
                cartCount={(built_in_cart ? cart.count : script_cart_count) ?? 0}
                onCart={() => (built_in_cart ? toggle_panel("cart") : emit("cart", {}))}
                onHide={toolbar.visibility === "always" ? undefined : () => set_toolbar_open(false)}
              />
          )}
          {has_toolbar && !toolbar_open && <ShowToolbarButton position={toolbar.position} onShow={() => set_toolbar_open(true)} />}
        </div>
      </div>

      {toast && (
        <div role="status" className="pointer-events-none fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-full bg-reader-ink px-4 py-[9px] text-sm text-white shadow-[0_8px_24px_rgba(0,0,0,0.2)]">
          {toast}
        </div>
      )}

      {grid_open && (
        <PageGrid
          title={publication.name}
          pages={manifest.pages}
          spreads={spreads}
          current={spread_index}
          onPick={(target) => {
            go_to(target);
            set_grid_open(false);
          }}
          onClose={() => set_grid_open(false)}
        />
      )}

      {page_numbers === "bar" && <PageSlider label={label} pageCount={page_count} spreadCount={spreads.length} spreadIndex={spread_index} onSpread={(index) => go_to(spreads[index][0])} />}

      {overlay?.kind === "images" && <ImageLightbox images={overlay.images} start={overlay.index} onClose={() => set_overlay(null)} />}
      {(overlay?.kind === "video" || overlay?.kind === "external") && <MediaLightbox overlay={overlay} onClose={() => set_overlay(null)} />}
    </div>
  );
}
