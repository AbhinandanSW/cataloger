/**
 * Custom code for the public viewer ("code injection", like Publitas).
 *
 * The workspace's script runs inside a hidden <iframe sandbox="allow-scripts"> with an
 * opaque origin: it can make network calls (analytics, your shop's API) but it cannot
 * read the viewer's DOM, our cookies, or call the Studio API as a signed-in member.
 * It talks to the viewer only through the small `api` below (postMessage both ways).
 */

export type ScriptInfo = {
  publication: { id: string; slug: string; name: string; pageCount: number };
  workspace: { slug: string; name: string };
  platform: "desktop" | "tablet" | "mobile";
};

/** Messages from the sandbox to the viewer. */
export type ScriptCommand =
  | { type: "ready" }
  | { type: "goToPage"; data: { page: number } }
  | { type: "openUrl"; data: { url: string; newTab: boolean } }
  | { type: "openExternal"; data: { url: string; options: { width?: number; height?: number } } }
  | { type: "setCartCount"; data: { count: number } }
  | { type: "productOverride"; data: { enabled: boolean } };

/** Events the viewer sends into the sandbox (api.on(name, fn)). */
export const SCRIPT_EVENTS = [
  { name: "open", data: "{ publication }", help: "The publication was opened." },
  { name: "page", data: "{ pages: [4, 5] }", help: "The reader turned to new pages." },
  { name: "hotspot", data: "{ hotspotId, type, page, label }", help: "Any hotspot was clicked." },
  { name: "product", data: "{ skus, page, hotspotId }", help: "A product hotspot was clicked." },
  { name: "custom:<key>", data: "{ config, page, hotspotId }", help: "A custom-action hotspot with that key was clicked." },
  { name: "cart", data: "{}", help: "The Cart button in the sidebar was clicked." },
] as const;

export const SCRIPT_METHODS = [
  { sig: "api.on(event, fn)", help: "Listen to an event (see the list)." },
  { sig: "api.goToPage(n)", help: "Turn to page n." },
  { sig: "api.openUrl(url, newTab = true)", help: "Open a link (http, https, mailto, tel)." },
  { sig: "api.openExternal(url, { width, height })", help: "Show a web page in a lightbox over the flipbook." },
  { sig: "api.setProductAction(fn | null)", help: "Replace the product panel with your own handler (e.g. your quick view)." },
  { sig: "api.setCartCount(n)", help: "Show a count on the Cart button (turn Cart on in Viewer settings)." },
  { sig: "api.publication / api.workspace / api.platform", help: "Info about what is open and on which device." },
] as const;

export const SCRIPT_EXAMPLES: { key: string; label: string; code: string }[] = [
  {
    key: "starter",
    label: "Starter",
    code: `window.viewerReady = (api, platform) => {
  console.log("Flipbook opened:", api.publication.name, "on", platform);

  api.on("page", ({ pages }) => {
    console.log("Reader is on pages", pages);
  });
};
`,
  },
  {
    key: "analytics",
    label: "Send events to your analytics",
    code: `window.viewerReady = (api) => {
  const track = (event, data) =>
    fetch("https://analytics.example.com/collect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, publication: api.publication.slug, ...data }),
    });

  api.on("open", () => track("flipbook_open", {}));
  api.on("page", ({ pages }) => track("flipbook_page", { pages }));
  api.on("hotspot", ({ type, label }) => track("flipbook_hotspot", { type, label }));
};
`,
  },
  {
    key: "cart",
    label: "Add to cart with a custom action",
    code: `// In the editor, add a Custom action hotspot with key "add_to_cart"
// and data like {"sku": "KT-2041"}. Turn on "Cart" in Viewer settings.
window.viewerReady = (api) => {
  let count = 0;

  api.on("custom:add_to_cart", async ({ config }) => {
    await fetch("https://shop.example.com/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: config.sku, qty: 1 }),
    });
    api.setCartCount(++count);
  });

  api.on("cart", () => api.openUrl("https://shop.example.com/cart"));
};
`,
  },
  {
    key: "quickview",
    label: "Use your own product quick view",
    code: `window.viewerReady = (api) => {
  // Product hotspots open your shop's quick view instead of the built-in panel.
  api.setProductAction(({ skus }) => {
    api.openExternal("https://shop.example.com/quick-view?sku=" + encodeURIComponent(skus[0]), {
      width: 720,
      height: 640,
    });
  });
};
`,
  },
];

const BOOTSTRAP = `(function () {
  var handlers = {};
  var productAction = null;
  var send = function (type, data) { parent.postMessage({ __fb: 1, type: type, data: data }, "*"); };
  var info = window.__FB_INFO__;
  var api = {
    publication: info.publication,
    workspace: info.workspace,
    platform: info.platform,
    on: function (event, fn) { (handlers[event] = handlers[event] || []).push(fn); },
    goToPage: function (page) { send("goToPage", { page: Number(page) }); },
    openUrl: function (url, newTab) { send("openUrl", { url: String(url), newTab: newTab !== false }); },
    openExternal: function (url, options) { send("openExternal", { url: String(url), options: options || {} }); },
    setCartCount: function (count) { send("setCartCount", { count: Number(count) || 0 }); },
    setProductAction: function (fn) {
      productAction = typeof fn === "function" ? fn : null;
      send("productOverride", { enabled: !!productAction });
    },
  };
  var safe = function (fn, data) { try { fn(data); } catch (err) { console.error("[flipbook custom code]", err); } };
  window.addEventListener("message", function (e) {
    if (e.source !== parent || !e.data || e.data.__fb !== 1 || e.data.type !== "event") return;
    (handlers[e.data.name] || []).forEach(function (fn) { safe(fn, e.data.data); });
    if (e.data.name === "product" && productAction) safe(productAction, e.data.data);
  });
  window.__FB_API__ = api;
})();`;

const READY = `(function () {
  try {
    if (typeof window.viewerReady === "function") window.viewerReady(window.__FB_API__, window.__FB_INFO__.platform);
  } catch (err) { console.error("[flipbook custom code]", err); }
  parent.postMessage({ __fb: 1, type: "ready" }, "*");
})();`;

/** `</script` inside user code or JSON would end the inline script early. */
const script_safe = (s: string) => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

/** The full HTML document loaded into the sandboxed iframe. */
export function build_script_document(code: string, info: ScriptInfo): string {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>
<script>window.__FB_INFO__ = ${script_safe(JSON.stringify(info))};</script>
<script>${BOOTSTRAP}</script>
<script>${script_safe(code)}</script>
<script>${READY}</script>
</body></html>`;
}

/** Only these link schemes may be opened on the script's behalf. */
export const is_allowed_script_url = (url: string, web_only = false) =>
  web_only ? /^https?:\/\//i.test(url) : /^(https?:\/\/|mailto:|tel:)/i.test(url);
