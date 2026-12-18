"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { build_script_document, is_allowed_script_url, type ScriptCommand, type ScriptInfo } from "@/common/viewer_script";

type Handlers = {
  goToPage: (page: number) => void;
  openExternal: (url: string, options: { width?: number; height?: number }) => void;
};

/**
 * Runs a workspace's custom code in a sandboxed iframe and bridges it to the viewer.
 * Returns the iframe's srcdoc (render it in <iframe sandbox="allow-scripts">), an
 * `emit` to send events in, and state the script controls (cart count, product override).
 */
export function useCustomScript(code: string | undefined, info: ScriptInfo, handlers: Handlers) {
  const frame_ref = useRef<HTMLIFrameElement | null>(null);
  // A callback ref, so the returned object holds no ref values and can be read during render.
  const attach_frame = useCallback((element: HTMLIFrameElement | null) => {
    frame_ref.current = element;
  }, []);
  const [ready, set_ready] = useState(false);
  const [cart_count, set_cart_count] = useState<number | null>(null);
  const [product_override, set_product_override] = useState(false);
  const queue = useRef<{ name: string; data: unknown }[]>([]);
  const handlers_ref = useRef(handlers);
  useEffect(() => {
    handlers_ref.current = handlers;
  });

  const enabled = !!code?.trim();
  const info_key = JSON.stringify(info);
  // Rebuild only when the code or the publication changes (not on every page turn).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- infoKey stands in for info
  const src_doc = useMemo(() => (enabled ? build_script_document(code!, info) : null), [enabled, code, info_key]);

  useEffect(() => {
    if (!src_doc) return;
    const on_message = (e: MessageEvent) => {
      // Only messages from OUR sandbox frame count.
      if (!frame_ref.current || e.source !== frame_ref.current.contentWindow) return;
      const msg = e.data as ({ __fb?: number } & ScriptCommand) | null;
      if (!msg || msg.__fb !== 1) return;
      switch (msg.type) {
        case "ready":
          set_ready(true);
          queue.current.splice(0).forEach((ev) => post(ev.name, ev.data));
          break;
        case "goToPage":
          if (Number.isFinite(msg.data.page)) handlers_ref.current.goToPage(msg.data.page);
          break;
        case "openUrl":
          if (is_allowed_script_url(msg.data.url)) {
            if (msg.data.newTab) window.open(msg.data.url, "_blank", "noopener,noreferrer");
            else window.location.assign(msg.data.url);
          }
          break;
        case "openExternal":
          if (is_allowed_script_url(msg.data.url, true)) handlers_ref.current.openExternal(msg.data.url, msg.data.options ?? {});
          break;
        case "setCartCount":
          set_cart_count(Math.max(0, Math.floor(msg.data.count)));
          break;
        case "productOverride":
          set_product_override(!!msg.data.enabled);
          break;
      }
    };
    const post = (name: string, data: unknown) =>
      frame_ref.current?.contentWindow?.postMessage({ __fb: 1, type: "event", name, data }, "*");
    window.addEventListener("message", on_message);
    return () => window.removeEventListener("message", on_message);
  }, [src_doc]);

  const emit = useCallback(
    (name: string, data: unknown = {}) => {
      if (!src_doc) return;
      if (!ready) {
        queue.current.push({ name, data });
        return;
      }
      frame_ref.current?.contentWindow?.postMessage({ __fb: 1, type: "event", name, data }, "*");
    },
    [src_doc, ready],
  );

  return { attachFrame: attach_frame, srcDoc: src_doc, emit, cartCount: cart_count, productOverride: product_override };
}
