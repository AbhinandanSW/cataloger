"use client";

import type { ProductCard } from "@/types/api";
import styles from "./FlipbookViewer.module.css";

/**
 * Add to cart button that turns into a − qty + stepper; stockOf() reads a product's stock label.
 */

/** Stock badge from the feed's availability text. */
export function stockOf(p: ProductCard): {
  label: string;
  tone: "stockIn" | "stockLow" | "stockOut";
} {
  const a = (p.availability ?? "").toLowerCase();
  if (/out|sold/.test(a)) return { label: "Out of stock", tone: "stockOut" };
  if (/low|few|limited|preorder|backorder/.test(a))
    return {
      label: a.includes("pre") ? "Pre-order" : "Low stock",
      tone: "stockLow",
    };
  return { label: "In stock", tone: "stockIn" };
}

/** "Add to cart", or − qty + once the product is in the cart; disabled when out of stock. */
export function CartControl({
  product,
  qty,
  onAdd,
  onSetQty,
  size = "md",
}: {
  product: ProductCard;
  qty: number;
  onAdd: () => void;
  onSetQty: (qty: number) => void;
  size?: "sm" | "md";
}) {
  const out = stockOf(product).tone === "stockOut";
  if (qty > 0) {
    return (
      <span
        className={`${styles.stepper} ${size === "sm" ? styles.stepperSm : ""}`}
        role="group"
        aria-label={`${product.title} in cart`}
      >
        <button
          type="button"
          onClick={() => onSetQty(qty - 1)}
          aria-label={qty === 1 ? "Remove from cart" : "One less"}
        >
          {qty === 1 ? "🗑" : "−"}
        </button>
        <span aria-live="polite">{qty} in cart</span>
        <button
          type="button"
          onClick={() => onSetQty(qty + 1)}
          aria-label="One more"
          disabled={out}
        >
          +
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`${styles.addBtn} ${size === "sm" ? styles.addBtnSm : ""}`}
      onClick={onAdd}
      disabled={out}
    >
      {out ? "Out of stock" : "Add to cart"}
    </button>
  );
}
