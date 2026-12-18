"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { INTERNAL_API_BASE } from "@/common/api_client";
import type { AnalyticsEventType } from "@/types/enums";

/**
 * Reader analytics: events are batched to POST /v/events every few seconds (and when the tab is
 * hidden), and mirrored to Google Analytics when the workspace set a GA4 measurement ID.
 */

type ReaderEvent = { type: AnalyticsEventType; page?: number; hotspotId?: string; sku?: string };

type GtagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };

const GA_EVENT_NAMES: Record<AnalyticsEventType, string> = {
  view: "flipbook_open",
  page: "flipbook_page_view",
  hotspot: "flipbook_hotspot_click",
  product: "flipbook_product_view",
  cta: "flipbook_shop_click",
};

const FLUSH_EVERY_MS = 5000;
const BATCH_SIZE = 50;

/** One id per browser tab, so a reader's events group into a visit. */
function session_id() {
  try {
    const existing = sessionStorage.getItem("fb_sid");
    if (existing) return existing;
    const id = crypto.randomUUID();
    sessionStorage.setItem("fb_sid", id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/** Loads Google's gtag.js once for a GA4 measurement ID (Settings › Viewer). */
function useGoogleAnalytics(measurement_id: string | undefined, enabled: boolean) {
  useEffect(() => {
    if (!enabled || !measurement_id || !/^G-[A-Z0-9]{4,16}$/.test(measurement_id)) return;

    const win = window as GtagWindow;
    if (!win.gtag) {
      win.dataLayer = win.dataLayer ?? [];
      // gtag.js reads the arguments object itself, as Google's snippet does.
      win.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        win.dataLayer!.push(arguments);
      };
      win.gtag("js", new Date());
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurement_id)}`;
      document.head.appendChild(script);
    }
    // Page views are sent per page turn, not per load.
    win.gtag("config", measurement_id, { send_page_view: false });
  }, [measurement_id, enabled]);
}

/** Returns `track(event)`. Does nothing in draft previews (`enabled` false). */
export function useReaderAnalytics(publication_id: string, enabled: boolean, ga?: { measurementId?: string; publicationName: string }) {
  const queue = useRef<ReaderEvent[]>([]);
  const session = useMemo(() => session_id(), []);

  const flush = useCallback(() => {
    if (!enabled || queue.current.length === 0) return;

    const body = JSON.stringify({ publicationId: publication_id, sessionId: session, events: queue.current.splice(0, BATCH_SIZE) });
    const url = `${INTERNAL_API_BASE}/v/events`;
    // sendBeacon survives the tab closing; fetch with keepalive is the fallback.
    if (!navigator.sendBeacon?.(url, new Blob([body], { type: "application/json" }))) {
      fetch(url, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  }, [enabled, publication_id, session]);

  useEffect(() => {
    const timer = setInterval(flush, FLUSH_EVERY_MS);
    const on_hide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", on_hide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", on_hide);
      flush();
    };
  }, [flush]);

  useGoogleAnalytics(ga?.measurementId, enabled);
  const ga_publication_name = ga?.measurementId ? ga.publicationName : null;

  return useCallback(
    (event: ReaderEvent) => {
      if (!enabled) return;
      queue.current.push(event);

      const gtag = (window as GtagWindow).gtag;
      if (!ga_publication_name || !gtag) return;
      gtag("event", GA_EVENT_NAMES[event.type], {
        publication_name: ga_publication_name,
        publication_id,
        ...(event.page != null && { page_number: event.page }),
        ...(event.sku && { item_id: event.sku }),
      });
    },
    [enabled, ga_publication_name, publication_id],
  );
}
