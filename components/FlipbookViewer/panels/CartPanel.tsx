"use client";

import { useState } from "react";
import { formatPrice } from "@/utils/format";
import styles from "../FlipbookViewer.module.css";
import type { CartItem } from "../types";

/**
 * Sidebar: the built-in cart with quantities, total and a demo checkout.
 */

/** The built-in cart (this browser only), with a demo checkout. */
export function CartPanel({
  items,
  onChange,
  onToast,
}: {
  items: CartItem[];
  onChange: (v: CartItem[]) => void;
  onToast: (t: string) => void;
}) {
  const [step, setStep] = useState<"cart" | "review" | "done">("cart");
  if (step === "done") {
    return (
      <div className={styles.cartDone}>
        <b>Order placed (demo)</b>
        <p className={styles.muted}>
          In a live setup this step hands the cart to the shop&apos;s own
          checkout.
        </p>
        <button
          type="button"
          className={styles.cta}
          onClick={() => setStep("cart")}
        >
          Continue browsing
        </button>
      </div>
    );
  }
  if (items.length === 0)
    return (
      <p className={styles.muted}>
        Your cart is empty. Open a product and choose Add to cart.
      </p>
    );
  const currency = items[0].currency;
  const total = items.reduce((n, c) => n + (c.price ?? 0) * c.qty, 0);
  const setQty = (sku: string, qty: number) =>
    onChange(
      qty <= 0
        ? items.filter((c) => c.sku !== sku)
        : items.map((c) => (c.sku === sku ? { ...c, qty } : c)),
    );
  return (
    <div className={styles.cart}>
      <ul className={styles.cartList}>
        {items.map((c) => (
          <li key={c.sku}>
            {c.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
              <img src={c.image} alt="" />
            ) : (
              <span className={styles.noImg} />
            )}
            <span className={styles.cartInfo}>
              <b>{c.title}</b>
              <small>{formatPrice(c.price, c.currency)}</small>
              {step === "cart" ? (
                <span
                  className={styles.qty}
                  role="group"
                  aria-label={`Quantity of ${c.title}`}
                >
                  <button
                    type="button"
                    onClick={() => setQty(c.sku, c.qty - 1)}
                    aria-label="One less"
                  >
                    −
                  </button>
                  <span>{c.qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty(c.sku, c.qty + 1)}
                    aria-label="One more"
                  >
                    +
                  </button>
                </span>
              ) : (
                <small>× {c.qty}</small>
              )}
            </span>
            <b className={styles.lineTotal}>
              {formatPrice((c.price ?? 0) * c.qty, c.currency)}
            </b>
          </li>
        ))}
      </ul>
      <div className={styles.cartTotal}>
        <span>Total</span>
        <b>{formatPrice(total, currency)}</b>
      </div>
      {step === "cart" ? (
        <>
          <button
            type="button"
            className={styles.cta}
            onClick={() => setStep("review")}
          >
            Checkout
          </button>
          <button
            type="button"
            className={styles.linkBtn}
            onClick={() => onChange([])}
          >
            Empty cart
          </button>
        </>
      ) : (
        <>
          <p className={styles.muted}>
            Demo checkout: nothing is charged or sent.
          </p>
          <button
            type="button"
            className={styles.cta}
            onClick={() => {
              onChange([]);
              setStep("done");
              onToast("Order placed (demo)");
            }}
          >
            Place order
          </button>
          <button
            type="button"
            className={styles.linkBtn}
            onClick={() => setStep("cart")}
          >
            Back to cart
          </button>
        </>
      )}
    </div>
  );
}
