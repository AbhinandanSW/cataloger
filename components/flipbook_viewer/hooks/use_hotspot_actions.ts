"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { video_embed_url } from "@/common/hotspots";
import type { ProductCard } from "@/types/api";
import type { Hotspot } from "@/types/overlay";
import { uploaded_video } from "../hotspot";
import type { Assets, Overlay } from "../types";
import { fetch_viewer_products } from "./use_viewer_products";
import type { useReaderAnalytics } from "./use_reader_analytics";
import type { useCart } from "./use_saved_and_cart";

type Options = {
  publicationId: string;
  assets: Assets;
  /** The page on screen, for analytics. */
  page: number;
  track: ReturnType<typeof useReaderAnalytics>;
  /** Sends an event to the workspace's custom code. */
  emit: (name: string, detail: Record<string, unknown>) => void;
  /** Custom code took over product hotspots (api.setProductAction). */
  productOverride: boolean;
  /** Without custom code the reader runs its own cart. */
  cart: ReturnType<typeof useCart> | null;
  goTo: (page: number) => void;
  openOverlay: (overlay: Overlay) => void;
  toast: (text: string) => void;
};

/** What happens when a reader clicks a hotspot, or its "+ Add to cart". */
export function useHotspotActions({ publicationId, assets, page, track, emit, productOverride, cart, goTo, openOverlay, toast }: Options) {
  const query_client = useQueryClient();
  // Which slide each slideshow shows now, so a click opens the lightbox on that image.
  const slide_index = useRef(new Map<string, number>());

  const add_to_cart = (product: ProductCard) => {
    cart?.add(product);
    track({ type: "cta", sku: product.sku, page });
    toast(`${product.title} added to cart`);
  };

  /** "Open in shop": the tab opens during the click (browsers block it later), then loads the product page. */
  const open_in_shop = (hotspot: Hotspot, skus: string[], page_number: number) => {
    const tab = window.open("", "_blank");
    fetch_viewer_products(query_client, publicationId, skus)
      .then((found) => {
        const url = found.find((product) => product.url)?.url;
        track({ type: "product", sku: skus[0], hotspotId: hotspot.id, page: page_number });
        if (!url || !tab) {
          // No shop link: show the details instead.
          tab?.close();
          openOverlay({ kind: "products", skus, hotspot });
          return;
        }
        tab.opener = null;
        tab.location.href = url;
        track({ type: "cta", sku: skus[0], hotspotId: hotspot.id, page: page_number });
      })
      .catch(() => tab?.close());
  };

  const run_action = (hotspot: Hotspot, page_number: number) => {
    const { action } = hotspot;
    track({ type: "hotspot", page: page_number, hotspotId: hotspot.id });
    emit("hotspot", { hotspotId: hotspot.id, type: action.type, page: page_number, label: hotspot.label ?? null });

    switch (action.type) {
      case "link":
        if (action.newTab && /^https?:/i.test(action.url)) window.open(action.url, "_blank", "noopener,noreferrer");
        else window.location.assign(action.url);
        return;

      case "page":
        return goTo(action.page);

      case "product":
        emit("product", { skus: action.skus, page: page_number, hotspotId: hotspot.id });
        if (productOverride) return;
        if (action.open === "shop") return open_in_shop(hotspot, action.skus, page_number);
        return openOverlay({ kind: "products", skus: action.skus, hotspot });

      case "video": {
        const src = action.source === "upload" ? uploaded_video(assets, action.assetId) : video_embed_url(action.url ?? "", action.autoplay);
        if (src) openOverlay({ kind: "video", src });
        return;
      }

      case "image": {
        const image = assets[action.assetId];
        if (image && action.display !== "embed") openOverlay({ kind: "images", images: [{ url: image.url, alt: action.alt }], index: 0 });
        return;
      }

      case "slideshow": {
        const images = action.assetIds.flatMap((id) => (assets[id] ? [{ url: assets[id].url, alt: hotspot.label ?? "" }] : []));
        if (images.length) openOverlay({ kind: "images", images, index: slide_index.current.get(hotspot.id) ?? 0 });
        return;
      }

      case "external":
        return openOverlay({ kind: "external", url: action.url, maxWidth: action.maxWidth, maxHeight: action.maxHeight });

      case "custom": {
        // For the workspace's custom code, for scripts on the page, and for a parent page embedding the reader.
        const detail = { key: action.key, config: action.config, hotspotId: hotspot.id, page: page_number };
        emit(`custom:${action.key}`, { config: action.config, hotspotId: hotspot.id, page: page_number });
        window.dispatchEvent(new CustomEvent("flipbook:action", { detail }));
        if (window.parent !== window) window.parent.postMessage({ type: "flipbook:action", ...detail }, "*");
        return;
      }
    }
  };

  /** "+ Add to cart" on a product hotspot: adds its first product at its live price. */
  const quick_add = async (hotspot: Hotspot, page_number: number) => {
    if (hotspot.action.type !== "product") return;
    // The workspace's own cart code decides what adding means.
    if (!cart) return run_action(hotspot, page_number);

    try {
      const [product] = await fetch_viewer_products(query_client, publicationId, [hotspot.action.skus[0]]);
      if (!product) return toast("This product is not available right now");
      if (/out/i.test(product.availability ?? "")) return toast(`${product.title} is out of stock`);
      add_to_cart(product);
    } catch {
      toast("Could not add to cart. Check your connection.");
    }
  };

  const remember_slide = (hotspot_id: string, index: number) => slide_index.current.set(hotspot_id, index);

  return { runAction: run_action, quickAdd: quick_add, addToCart: add_to_cart, rememberSlide: remember_slide };
}
