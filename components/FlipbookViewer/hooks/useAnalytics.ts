"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { AnalyticsEventType } from "@/types/enums";
import { API_BASE } from "@/utils/apiClient";

/**
 * Reader analytics: batches events to POST /v/events and mirrors them to Google Analytics when configured.
 */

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

export function useAnalytics(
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
