"use client";

import { useQuery } from "@tanstack/react-query";
import type { ProductCard } from "@/types/api";
import { apiFetch } from "@/utils/apiClient";
import { formatPrice } from "@/utils/format";
import { stockOf, CartControl } from "../CartControl";
import styles from "../FlipbookViewer.module.css";
import type { OnScreenProduct } from "../types";

/**
 * Sidebar: every product with a hotspot on the pages on screen, with price, stock and Add to cart.
 */

/** Products with hotspots on the pages on screen, with live price and a quick add to cart. */
export function ProductsOnPagePanel({
  publicationId,
  currency,
  items,
  qtyOf,
  onSetQty,
  onOpen,
  onAdd,
}: {
  publicationId: string;
  currency: string;
  items: OnScreenProduct[];
  qtyOf: (sku: string) => number;
  onSetQty: (sku: string, qty: number) => void;
  onOpen: (item: OnScreenProduct) => void;
  onAdd?: (p: ProductCard) => void;
}) {
  const skus = items.map((i) => i.sku);
  const products = useQuery({
    queryKey: ["products", publicationId, skus],
    queryFn: () =>
      apiFetch<ProductCard[]>("/v/products/resolve", {
        method: "POST",
        body: { publicationId, skus },
      }),
    enabled: skus.length > 0,
  });
  if (items.length === 0)
    return (
      <p className={styles.muted}>
        No product hotspots on these pages. Turn the page to see more.
      </p>
    );
  const found = new Map((products.data ?? []).map((p) => [p.sku, p]));
  return (
    <ul className={styles.cardList}>
      {items.map((item) => {
        const p = found.get(item.sku);
        const onSale =
          !!p &&
          p.salePrice != null &&
          p.price != null &&
          p.salePrice < p.price;
        const stock = p ? stockOf(p) : null;
        return (
          <li key={item.sku} className={styles.pCard}>
            <button
              type="button"
              className={styles.pCardMain}
              onClick={() => onOpen(item)}
              aria-label={`View ${p?.title ?? item.sku}`}
            >
              <span className={styles.pCardImg}>
                {p?.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
                  <img src={p.images[0]} alt="" />
                ) : null}
                <span className={styles.pagePill}>p. {item.page}</span>
              </span>
              <span className={styles.pCardInfo}>
                <b className={styles.pCardTitle}>
                  {p?.title ?? (products.isPending ? "Loading…" : item.sku)}
                </b>
                {p ? (
                  <span className={styles.pCardPrice}>
                    <b className={onSale ? styles.sale : undefined}>
                      {formatPrice(
                        onSale ? p.salePrice : p.price,
                        p.currency || currency,
                      )}
                    </b>
                    {onSale && (
                      <s>{formatPrice(p.price, p.currency || currency)}</s>
                    )}
                  </span>
                ) : (
                  !products.isPending && (
                    <small className={styles.muted}>
                      Not in the product feed
                    </small>
                  )
                )}
                {stock && (
                  <span className={`${styles.stock} ${styles[stock.tone]}`}>
                    {stock.label}
                  </span>
                )}
              </span>
            </button>
            {onAdd && p && (
              <CartControl
                product={p}
                qty={qtyOf(item.sku)}
                onAdd={() => onAdd(p)}
                onSetQty={(n) => onSetQty(item.sku, n)}
                size="sm"
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
