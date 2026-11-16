"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import type { ProductCard } from "@/types/api";
import { apiFetch } from "@/utils/apiClient";
import { formatPrice } from "@/utils/format";
import { stockOf, CartControl } from "../CartControl";
import styles from "../FlipbookViewer.module.css";
import type { SavedItem } from "../types";

/**
 * Product details for a product hotspot, as a side panel or a full-page view.
 */

export function ProductPanel({
  publicationId,
  currency,
  skus,
  variant,
  saved,
  onSave,
  onAdd,
  qtyOf,
  onSetQty,
  onOpenCart,
  onClose,
  onTrack,
}: {
  publicationId: string;
  currency: string;
  skus: string[];
  /** side: panel beside the pages · modal: large view over the catalog */
  variant: "side" | "modal";
  saved: SavedItem[];
  onSave: (item: SavedItem) => void;
  /** Built-in cart; absent when the workspace's custom code runs the cart. */
  onAdd?: (p: ProductCard) => void;
  qtyOf: (sku: string) => number;
  onSetQty: (sku: string, qty: number) => void;
  onOpenCart: () => void;
  onClose: () => void;
  onTrack: (sku: string, type: "product" | "cta") => void;
}) {
  const products = useQuery({
    queryKey: ["products", publicationId, skus],
    queryFn: () =>
      apiFetch<ProductCard[]>("/v/products/resolve", {
        method: "POST",
        body: { publicationId, skus },
      }),
  });

  useEffect(() => {
    skus.forEach((s) => onTrack(s, "product"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened hotspot
  }, [skus.join(",")]);
  const found = new Map((products.data ?? []).map((p) => [p.sku, p]));

  return (
    <>
      {variant === "modal" && (
        <button
          type="button"
          className={styles.productBackdrop}
          aria-label="Close"
          onClick={onClose}
        />
      )}
      <aside
        className={`${styles.productPanel} ${variant === "modal" ? styles.productModal : ""}`}
        aria-label="Products"
        role={variant === "modal" ? "dialog" : undefined}
      >
        <div className={styles.productHead}>
          <b>{skus.length > 1 ? `${skus.length} products` : "Product"}</b>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={styles.iconBtn}
          >
            ×
          </button>
        </div>
        {products.isPending && <p className={styles.muted}>Loading…</p>}
        <div className={styles.productList}>
          {skus.map((sku) => {
            const p = found.get(sku);
            const isSaved = saved.some((s) => s.sku === sku);
            if (!p) {
              return (
                <div key={sku} className={styles.product}>
                  <div className={styles.productImg} />
                  <h4>Product {sku}</h4>
                  <p className={styles.muted}>
                    Details appear here once the product feed is connected.
                  </p>
                </div>
              );
            }
            const onSale =
              p.salePrice != null && p.price != null && p.salePrice < p.price;
            return (
              <div key={sku} className={styles.product}>
                {p.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
                  <img
                    className={styles.productImg}
                    src={p.images[0]}
                    alt={p.title}
                  />
                ) : (
                  <div className={styles.productImg} />
                )}
                <h4>{p.title}</h4>
                <div className={styles.price}>
                  <b className={onSale ? styles.sale : ""}>
                    {formatPrice(
                      onSale ? p.salePrice : p.price,
                      p.currency || currency,
                    )}
                  </b>
                  {onSale && (
                    <s>{formatPrice(p.price, p.currency || currency)}</s>
                  )}
                  {p.availability && (
                    <span
                      className={`${styles.stock} ${styles[stockOf(p).tone]}`}
                    >
                      {stockOf(p).label}
                    </span>
                  )}
                </div>
                {p.description && (
                  <p className={styles.desc}>{p.description}</p>
                )}
                {onAdd && (
                  <div className={styles.cartRow}>
                    <CartControl
                      product={p}
                      qty={qtyOf(sku)}
                      onAdd={() => onAdd(p)}
                      onSetQty={(n) => onSetQty(sku, n)}
                    />
                    {qtyOf(sku) > 0 && (
                      <button
                        type="button"
                        className={styles.linkBtn}
                        onClick={onOpenCart}
                      >
                        View cart
                      </button>
                    )}
                  </div>
                )}
                {p.url && (
                  <a
                    className={onAdd ? styles.ctaSecondary : styles.cta}
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => onTrack(sku, "cta")}
                  >
                    View in shop
                  </a>
                )}
                <button
                  type="button"
                  className={styles.save}
                  aria-pressed={isSaved}
                  onClick={() =>
                    onSave({
                      sku,
                      title: p.title,
                      image: p.images[0],
                      url: p.url,
                    })
                  }
                >
                  {isSaved ? "♥ Saved" : "♡ Save"}
                </button>
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}
