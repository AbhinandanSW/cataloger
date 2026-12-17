"use client";

import { cn } from "@/common/cn";
import type { ProductCard } from "@/types/api";
import { stockOf } from "./reader_ui";

type CartControlProps = {
  product: ProductCard;
  qty: number;
  onAdd: () => void;
  onSetQty: (qty: number) => void;
  size?: "sm" | "md";
};

/** "Add to cart", which becomes − qty + once the product is in the cart. Disabled when out of stock. */
export function CartControl({ product, qty, onAdd, onSetQty, size = "md" }: CartControlProps) {
  const out_of_stock = stockOf(product).tone === "out";
  const height = size === "sm" ? "h-[34px] text-sm" : "h-10 text-base";

  if (qty > 0) {
    return (
      <span
        role="group"
        aria-label={`${product.title} in cart`}
        className={cn(
          "grid items-center overflow-hidden rounded-md border-[1.5px] border-reader-accent bg-reader-accent-soft",
          size === "sm" ? "grid-cols-[34px_1fr_34px]" : "grid-cols-[40px_1fr_40px]",
          height,
        )}
      >
        <button
          type="button"
          onClick={() => onSetQty(qty - 1)}
          aria-label={qty === 1 ? "Remove from cart" : "One less"}
          className="h-full cursor-pointer border-0 bg-reader-accent text-lg text-white"
        >
          {qty === 1 ? "🗑" : "−"}
        </button>
        <span aria-live="polite" className="text-center text-sm font-semibold tabular-nums text-reader-accent">
          {qty} in cart
        </span>
        <button
          type="button"
          onClick={() => onSetQty(qty + 1)}
          aria-label="One more"
          disabled={out_of_stock}
          className="h-full cursor-pointer border-0 bg-reader-accent text-lg text-white disabled:cursor-default disabled:opacity-40"
        >
          +
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onAdd}
      disabled={out_of_stock}
      className={cn(
        "w-full cursor-pointer rounded-md border-0 bg-reader-accent font-semibold text-white not-disabled:hover:brightness-108 disabled:cursor-default disabled:bg-[#e3e8e5] disabled:text-[#6b7a72]",
        height,
      )}
    >
      {out_of_stock ? "Out of stock" : "Add to cart"}
    </button>
  );
}
