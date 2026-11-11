"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FormError } from "@/components/FormError/FormError";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { PlanNotice } from "@/components/PlanNotice/PlanNotice";
import { Select } from "@/components/Select/Select";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFeeds, useProducts } from "@/hooks/useFeeds";
import { useWorkspace } from "@/hooks/useWorkspace";
import { formatPrice } from "@/utils/format";
import { hasAdminRights } from "@/utils/roles";
import styles from "./page.module.css";

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Products />
    </Suspense>
  );
}

function Products() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const feeds = useFeeds(ws);
  const [q, setQ] = useState("");
  const [feed, setFeed] = useState("");
  const [active, setActive] = useState<"active" | "inactive" | "all">("active");
  const term = useDebouncedValue(q.trim(), 250);
  const products = useProducts(ws, { q: term, feed: feed || undefined, active, limit: 200 });
  const base = `/w/${ws}`;
  const noFeeds = feeds.data?.length === 0;

  return (
    <div className={styles.page}>
      <title>{`Products · ${workspace.data?.workspace.name ?? "Flipbook Studio"}`}</title>
      <PageHeader
        crumbs={workspace.data?.workspace.name}
        title="Products"
        description="Products come from your feeds. Product hotspots show their live price, stock and photos."
        tabs={[
          { href: `${base}/products`, label: "Products", active: true },
          { href: `${base}/products/feeds`, label: "Feeds", active: false },
        ]}
      />
      <PlanNotice ws={ws} feature="products" />

      {noFeeds ? (
        <EmptyState
          title="No product feed yet"
          action={
            hasAdminRights(workspace.data?.role) ? (
              <Link className={styles.primaryLink} href={`${base}/products/feeds/new`}>
                Connect a feed
              </Link>
            ) : undefined
          }
        >
          Connect a TSV, CSV or XML feed (for example your Google Shopping feed) to show prices and stock in your
          flipbooks.
        </EmptyState>
      ) : (
        <>
          <div className={styles.toolbar}>
            <input
              type="search"
              className={styles.search}
              placeholder="Search by name or SKU…"
              aria-label="Search products"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <Select
              className={styles.filter}
              ariaLabel="Feed"
              value={feed}
              onChange={setFeed}
              options={[{ value: "", label: "All feeds" }, ...(feeds.data ?? []).map((f) => ({ value: f.id, label: f.name }))]}
            />
            <Select
              className={styles.filter}
              ariaLabel="Status"
              value={active}
              onChange={setActive}
              options={[
                { value: "active", label: "In the feed" },
                { value: "inactive", label: "Removed from the feed" },
                { value: "all", label: "All products" },
              ]}
            />
            <span className={styles.count}>{products.data ? `${products.data.length}${products.data.length === 200 ? "+" : ""} products` : ""}</span>
          </div>

          <FormError error={products.error} />

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th className={styles.num}>Price</th>
                  <th>Stock</th>
                  <th>Feed</th>
                </tr>
              </thead>
              <tbody>
                {products.data?.map((p) => {
                  const onSale = p.salePrice != null && p.price != null && p.salePrice < p.price;
                  const out = p.availability && /out/i.test(p.availability);
                  return (
                    <tr key={p.id} className={p.active ? undefined : styles.inactive}>
                      <td>
                        <span className={styles.product}>
                          {p.image ? (
                            // eslint-disable-next-line @next/next/no-img-element -- retailer image URL from the feed
                            <img src={p.image} alt="" loading="lazy" />
                          ) : (
                            <span className={styles.noImg} />
                          )}
                          <span>
                            {p.url ? (
                              <a href={p.url} target="_blank" rel="noreferrer">
                                {p.title}
                              </a>
                            ) : (
                              p.title
                            )}
                            {p.brand && <small>{p.brand}</small>}
                          </span>
                        </span>
                      </td>
                      <td>
                        <code>{p.sku}</code>
                      </td>
                      <td className={styles.num}>
                        {onSale ? (
                          <>
                            <b className={styles.sale}>{formatPrice(p.salePrice, p.currency)}</b>{" "}
                            <s>{formatPrice(p.price, p.currency)}</s>
                          </>
                        ) : (
                          formatPrice(p.price, p.currency)
                        )}
                      </td>
                      <td>
                        {!p.active ? (
                          <span className={styles.pillIdle}>Removed</span>
                        ) : out ? (
                          <span className={styles.pillBad}>Out of stock</span>
                        ) : (
                          <span className={styles.pillOk}>{p.availability ? "In stock" : "—"}</span>
                        )}
                      </td>
                      <td className={styles.muted}>{p.feedName}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {products.data?.length === 0 && <p className={styles.emptyRow}>No products match.</p>}
          </div>
        </>
      )}
    </div>
  );
}
