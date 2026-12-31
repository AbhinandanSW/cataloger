/** Copyable request examples for the REST API section, filled in with this workspace. */

export type ExampleLanguage = "curl" | "js";

export function list_example(language: ExampleLanguage, base: string, ws: string) {
  if (language === "curl") {
    return `curl "${base}/workspaces/${ws}/publications?status=live" \\
  -H "Authorization: Bearer $FLIPBOOK_API_KEY"`;
  }
  return `const res = await fetch("${base}/workspaces/${ws}/publications?status=live", {
  headers: { Authorization: \`Bearer \${process.env.FLIPBOOK_API_KEY}\` },
});
if (!res.ok) throw new Error((await res.json()).error.message);
const publications = await res.json();`;
}

export function publish_example(language: ExampleLanguage, base: string) {
  if (language === "curl") {
    return `curl -X POST "${base}/publications/PUBLICATION_ID/status" \\
  -H "Authorization: Bearer $FLIPBOOK_WRITE_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"status":"live"}'`;
  }
  return `await fetch("${base}/publications/PUBLICATION_ID/status", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.FLIPBOOK_WRITE_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ status: "live" }),
});`;
}

export const CART_SCRIPT_EXAMPLE = `window.viewerReady = (api) => {
  let count = 0;
  api.on("product", async ({ skus }) => {
    await fetch("https://shop.example/cart/add", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: skus[0], qty: 1 }),
      credentials: "include",
    });
    api.setCartCount(++count);
  });
  api.on("cart", () => api.openUrl("https://shop.example/cart"));
};`;

export const CSV_FEED_EXAMPLE = `id,title,price,sale_price,availability,image_link,link
KT-2041,Pour-over kettle,4999 INR,4499 INR,in stock,https://shop.example/kt.jpg,https://shop.example/kt`;

export function embed_example(origin: string, ws: string, name: string) {
  return `<iframe src="${origin}/v/${ws}/your-publication/embed"
  style="width:100%;aspect-ratio:4/3;border:0"
  allow="fullscreen; clipboard-write" loading="lazy"
  title="${name.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")} catalog"></iframe>`;
}
