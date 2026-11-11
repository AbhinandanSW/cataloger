"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/Button/Button";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { PlanNotice } from "@/components/PlanNotice/PlanNotice";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useOrigin } from "@/hooks/useOrigin";
import { useWorkspace } from "@/hooks/useWorkspace";
import { FEED_FIELDS } from "@/types/settings";
import { API_BASE } from "@/utils/apiClient";
import { SCRIPT_EVENTS, SCRIPT_METHODS } from "@/utils/viewerScript";
import styles from "./page.module.css";

/**
 * Integrations: every way to connect Flipbook Studio to other systems, with copyable
 * examples filled in with this workspace's address.
 */
export default function IntegrationsPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Integrations />
    </Suspense>
  );
}

type Endpoint = { method: "GET" | "POST"; path: string; access: "read" | "write"; what: string };

const ENDPOINTS: Endpoint[] = [
  { method: "GET", path: "/workspaces/{ws}", access: "read", what: "Workspace name, slug and viewer settings" },
  { method: "GET", path: "/workspaces/{ws}/publications", access: "read", what: "List publications (?status=live&q=spring&folder=…)" },
  { method: "GET", path: "/publications/{id}", access: "read", what: "One publication: status, page count, links, versions" },
  { method: "GET", path: "/publications/{id}/progress", access: "read", what: "Conversion progress of an upload" },
  { method: "GET", path: "/publications/{id}/pages", access: "read", what: "Pages with image URLs and hotspots" },
  { method: "GET", path: "/publications/{id}/versions", access: "read", what: "Published versions" },
  { method: "POST", path: "/publications/{id}/status", access: "write", what: 'Go live, unlisted, draft or archived: {"status":"live"}' },
  { method: "POST", path: "/publications/{id}/publish", access: "write", what: "Publish the latest draft changes" },
  { method: "GET", path: "/workspaces/{ws}/products", access: "read", what: "Search products (?q=sofa)" },
  { method: "GET", path: "/products/{id}", access: "read", what: "One product with price, stock and where it is used" },
  { method: "GET", path: "/workspaces/{ws}/feeds", access: "read", what: "Product feeds and their last sync" },
  { method: "GET", path: "/feeds/{id}", access: "read", what: "One feed" },
  { method: "POST", path: "/feeds/{id}/sync", access: "write", what: "Start a feed sync now (e.g. after a price change)" },
  { method: "GET", path: "/feeds/{id}/runs", access: "read", what: "Sync history with row errors" },
  { method: "GET", path: "/workspaces/{ws}/analytics", access: "read", what: "Workspace analytics (?from=2026-11-01&to=2026-11-30)" },
  { method: "GET", path: "/publications/{id}/analytics", access: "read", what: "Analytics of one publication" },
];

const SECTIONS = [
  { id: "api", label: "REST API" },
  { id: "endpoints", label: "Endpoints" },
  { id: "embed", label: "Embed the reader" },
  { id: "code", label: "Custom code" },
  { id: "feeds", label: "Product feeds" },
  { id: "ga4", label: "Google Analytics 4" },
  { id: "soon", label: "Coming next" },
];

function Integrations() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const origin = useOrigin();
  const base = `${origin}${API_BASE}`;
  const [lang, setLang] = useState<"curl" | "js">("curl");
  if (!workspace.data) return <div className={styles.page} />;
  const name = workspace.data.workspace.name;

  const listExample =
    lang === "curl"
      ? `curl "${base}/workspaces/${ws}/publications?status=live" \\
  -H "Authorization: Bearer $FLIPBOOK_API_KEY"`
      : `const res = await fetch("${base}/workspaces/${ws}/publications?status=live", {
  headers: { Authorization: \`Bearer \${process.env.FLIPBOOK_API_KEY}\` },
});
if (!res.ok) throw new Error((await res.json()).error.message);
const publications = await res.json();`;
  const publishExample =
    lang === "curl"
      ? `curl -X POST "${base}/publications/PUBLICATION_ID/status" \\
  -H "Authorization: Bearer $FLIPBOOK_WRITE_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"status":"live"}'`
      : `await fetch("${base}/publications/PUBLICATION_ID/status", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.FLIPBOOK_WRITE_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ status: "live" }),
});`;

  return (
    <div className={styles.page}>
      <title>{`Integrations · ${name}`}</title>
      <PageHeader
        crumbs={name}
        title="Integrations"
        description="Connect Flipbook Studio to your shop, CMS, website and analytics. Examples below use this workspace's address."
      />

      <nav className={styles.toc} aria-label="On this page">
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`}>
            {s.label}
          </a>
        ))}
      </nav>

      <section id="api" className={styles.card}>
        <h2>REST API</h2>
        <PlanNotice ws={ws} feature="apiAccess">
          The API answers 403 for this workspace until API access is included.
        </PlanNotice>
        <p>
          Call the API from your servers with an API key. Create keys in{" "}
          <Link href={`/w/${ws}/settings?tab=api`}>Settings → API</Link> (admins). A <b>read</b> key lists and reads; a <b>write</b>{" "}
          key can also publish and start feed syncs. Keys only see this workspace. Keep keys on your server: never put them in a
          web page or an app.
        </p>
        <dl className={styles.facts}>
          <dt>Base URL</dt>
          <dd>
            <code>{base}</code>
          </dd>
          <dt>Workspace</dt>
          <dd>
            <code>{ws}</code> (use it as <code>{"{ws}"}</code>)
          </dd>
          <dt>Authentication</dt>
          <dd>
            <code>Authorization: Bearer fbk_…</code>
          </dd>
          <dt>Format</dt>
          <dd>JSON in, JSON out. Times are ISO 8601 in UTC.</dd>
        </dl>
        <div className={styles.langs} role="group" aria-label="Example language">
          <button type="button" aria-pressed={lang === "curl"} onClick={() => setLang("curl")}>
            curl
          </button>
          <button type="button" aria-pressed={lang === "js"} onClick={() => setLang("js")}>
            JavaScript
          </button>
        </div>
        <Code title="List live publications" code={listExample} />
        <Code title="Put a publication live (write key)" code={publishExample} />
        <h3>Errors</h3>
        <p>
          Errors always look like <code>{`{"error":{"code":"…","message":"…"}}`}</code>. Show <code>message</code> to people; branch on{" "}
          <code>code</code>.
        </p>
        <table className={styles.table}>
          <tbody>
            {[
              ["401", "invalid_api_key", "The key is wrong or was revoked."],
              ["403", "api_key_not_allowed", "That endpoint is not open to API keys (e.g. members, settings)."],
              ["403", "forbidden", "A read key tried to change something."],
              ["403", "plan_limit", "The plan does not include this, or a limit is reached (details say which)."],
              ["404", "not_found", "It does not exist in this workspace."],
              ["409", "not_ready / conflict", "Wait until the PDF has converted, or reload and retry."],
              ["400", "bad_request", "The body is invalid; details list the fields."],
            ].map(([s, c, w]) => (
              <tr key={c}>
                <td>
                  <code>{s}</code>
                </td>
                <td>
                  <code>{c}</code>
                </td>
                <td>{w}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section id="endpoints" className={styles.card}>
        <h2>Endpoints for API keys</h2>
        <p>Paths are relative to the base URL. Other endpoints of the studio only accept a signed-in person.</p>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Method</th>
                <th scope="col">Path</th>
                <th scope="col">Key</th>
                <th scope="col">What it does</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map((e) => (
                <tr key={e.method + e.path}>
                  <td>
                    <span className={e.method === "GET" ? styles.get : styles.post}>{e.method}</span>
                  </td>
                  <td>
                    <code>{e.path.replace("{ws}", ws)}</code>
                  </td>
                  <td>{e.access}</td>
                  <td>{e.what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="embed" className={styles.card}>
        <h2>Embed the reader on your website</h2>
        <p>
          Paste this where the flipbook should appear. Replace <code>your-publication</code> with the publication&apos;s address
          (shown on its page). Add <code>?page=4</code> to open on a page.
        </p>
        <Code
          title="HTML"
          code={`<iframe src="${origin}/v/${ws}/your-publication/embed"
  style="width:100%;aspect-ratio:4/3;border:0"
  allow="fullscreen; clipboard-write" loading="lazy"
  title="${name} catalog"></iframe>`}
        />
        <p>
          Direct link: <code>{`${origin}/v/${ws}/your-publication`}</code>. All live catalogs of this workspace:{" "}
          <code>{`${origin}/v/${ws}`}</code>.
        </p>
      </section>

      <section id="code" className={styles.card}>
        <h2>Custom code in the reader</h2>
        <PlanNotice ws={ws} feature="customCode" />
        <p>
          Code saved in <Link href={`/w/${ws}/settings?tab=code`}>Settings → Custom code</Link> runs in every flipbook of this
          workspace, in a sandbox: it can call your own APIs (cart, analytics) but cannot read the page or its cookies.
        </p>
        <div className={styles.twoCols}>
          <div>
            <h3>Methods</h3>
            <ul className={styles.list}>
              {SCRIPT_METHODS.map((m) => (
                <li key={m.sig}>
                  <code>{m.sig}</code>
                  <span>{m.help}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Events</h3>
            <ul className={styles.list}>
              {SCRIPT_EVENTS.map((e) => (
                <li key={e.name}>
                  <code>{`api.on("${e.name}", ${e.data} => …)`}</code>
                  <span>{e.help}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Code
          title="Add to cart from a product hotspot"
          code={`window.viewerReady = (api) => {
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
};`}
        />
      </section>

      <section id="feeds" className={styles.card}>
        <h2>Product feeds</h2>
        <PlanNotice ws={ws} feature="products" />
        <p>
          Connect a feed in <Link href={`/w/${ws}/products/feeds/new`}>Products → Feeds</Link>: a URL we fetch on a schedule, or an
          uploaded file. Formats: CSV, TSV and Google Shopping XML (RSS or Atom). Column names are matched for you; you can change
          the mapping. Start a sync from your systems with <code>POST /feeds/{"{id}"}/sync</code>.
        </p>
        <h3>Fields</h3>
        <ul className={styles.fields}>
          {FEED_FIELDS.map((f) => (
            <li key={f}>
              <code>{f}</code>
              {f === "sku" || f === "title" ? <small>required</small> : null}
            </li>
          ))}
        </ul>
        <Code
          title="Smallest CSV feed"
          code={`id,title,price,sale_price,availability,image_link,link
KT-2041,Pour-over kettle,4999 INR,4499 INR,in stock,https://shop.example/kt.jpg,https://shop.example/kt`}
        />
      </section>

      <section id="ga4" className={styles.card}>
        <h2>Google Analytics 4</h2>
        <PlanNotice ws={ws} feature="googleAnalytics" />
        <p>
          Add your measurement ID (G-…) in <Link href={`/w/${ws}/settings?tab=viewer`}>Settings → Viewer</Link>. Every flipbook then
          also sends these events to your GA4 property, with <code>publication_name</code>, <code>publication_id</code>,{" "}
          <code>page_number</code> and <code>item_id</code> (SKU):
        </p>
        <ul className={styles.fields}>
          {["flipbook_open", "flipbook_page_view", "flipbook_hotspot_click", "flipbook_product_view", "flipbook_shop_click"].map((e) => (
            <li key={e}>
              <code>{e}</code>
            </li>
          ))}
        </ul>
        <p className={styles.muted}>Mention GA4 in your site&apos;s cookie notice where the law requires consent.</p>
      </section>

      <section id="soon" className={styles.card}>
        <h2>Coming next</h2>
        <ul className={styles.list}>
          <li>
            <b>Webhooks</b>
            <span>Notify your systems when a publication is converted, published or a feed sync fails.</span>
          </li>
          <li>
            <b>Upload through the API</b>
            <span>Create publications from your CMS without the studio.</span>
          </li>
          <li>
            <b>Single sign-on</b>
            <span>Sign in with your company account (Google Workspace, Microsoft).</span>
          </li>
        </ul>
      </section>
    </div>
  );
}

function Code({ title, code }: { title: string; code: string }) {
  const { copied, copy } = useCopyToClipboard();
  return (
    <figure className={styles.code}>
      <figcaption>
        <span>{title}</span>
        <Button size="sm" variant="ghost" onClick={() => void copy(code)} aria-label={`Copy: ${title}`}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </figcaption>
      <pre>{code}</pre>
    </figure>
  );
}
