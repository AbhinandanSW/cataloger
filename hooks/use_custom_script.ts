"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildScriptDocument, isAllowedScriptUrl, type ScriptCommand, type ScriptInfo } from "@/common/viewer_script";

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
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  // A callback ref, so the returned object holds no ref values and can be read during render.
  const attachFrame = useCallback((element: HTMLIFrameElement | null) => {
    frameRef.current = element;
  }, []);
  const [ready, setReady] = useState(false);
  const [cartCount, setCartCount] = useState<number | null>(null);
  const [productOverride, setProductOverride] = useState(false);
  const queue = useRef<{ name: string; data: unknown }[]>([]);
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const enabled = !!code?.trim();
  const infoKey = JSON.stringify(info);
  // Rebuild only when the code or the publication changes (not on every page turn).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- infoKey stands in for info
  const srcDoc = useMemo(() => (enabled ? buildScriptDocument(code!, info) : null), [enabled, code, infoKey]);

  useEffect(() => {
    if (!srcDoc) return;
    const onMessage = (e: MessageEvent) => {
      // Only messages from OUR sandbox frame count.
      if (!frameRef.current || e.source !== frameRef.current.contentWindow) return;
      const msg = e.data as ({ __fb?: number } & ScriptCommand) | null;
      if (!msg || msg.__fb !== 1) return;
      switch (msg.type) {
        case "ready":
          setReady(true);
          queue.current.splice(0).forEach((ev) => post(ev.name, ev.data));
          break;
        case "goToPage":
          if (Number.isFinite(msg.data.page)) handlersRef.current.goToPage(msg.data.page);
          break;
        case "openUrl":
          if (isAllowedScriptUrl(msg.data.url)) {
            if (msg.data.newTab) window.open(msg.data.url, "_blank", "noopener,noreferrer");
            else window.location.assign(msg.data.url);
          }
          break;
        case "openExternal":
          if (isAllowedScriptUrl(msg.data.url, true)) handlersRef.current.openExternal(msg.data.url, msg.data.options ?? {});
          break;
        case "setCartCount":
          setCartCount(Math.max(0, Math.floor(msg.data.count)));
          break;
        case "productOverride":
          setProductOverride(!!msg.data.enabled);
          break;
      }
    };
    const post = (name: string, data: unknown) =>
      frameRef.current?.contentWindow?.postMessage({ __fb: 1, type: "event", name, data }, "*");
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [srcDoc]);

  const emit = useCallback(
    (name: string, data: unknown = {}) => {
      if (!srcDoc) return;
      if (!ready) {
        queue.current.push({ name, data });
        return;
      }
      frameRef.current?.contentWindow?.postMessage({ __fb: 1, type: "event", name, data }, "*");
    },
    [srcDoc, ready],
  );

  return { attachFrame, srcDoc, emit, cartCount, productOverride };
}
