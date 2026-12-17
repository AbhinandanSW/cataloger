import { useState } from "react";
import type { ProductCard } from "@/types/api";
import type { CartItem, SavedItem } from "../types";

/**
 * Lists kept in this browser only (localStorage), one per publication:
 * saved products (the heart button) and the reader's built-in cart.
 */
function useLocalList<T>(key: string): [T[], (v: T[]) => void] {
  const [items, setItems] = useState<T[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      return [];
    }
  });
  const set = (v: T[]) => {
    setItems(v);
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {}
  };
  return [items, set];
}

/** Favourites. */
export function useSaved(publicationId: string) {
  return useLocalList<SavedItem>(`fb_saved_${publicationId}`);
}

/** The built-in cart (used when the workspace has no custom cart code). */
export function useCart(publicationId: string, fallbackCurrency: string) {
  const [items, setItems] = useLocalList<CartItem>(`fb_cart_${publicationId}`);

  const qtyOf = (sku: string) => items.find((c) => c.sku === sku)?.qty ?? 0;

  /** Sets a quantity; 0 removes the product. */
  const setQty = (sku: string, qty: number) =>
    setItems(
      qty <= 0
        ? items.filter((c) => c.sku !== sku)
        : items.map((c) => (c.sku === sku ? { ...c, qty } : c)),
    );

  /** Adds one, at the sale price when there is one. */
  const add = (p: ProductCard) => {
    const onSale =
      p.salePrice != null && p.price != null && p.salePrice < p.price;
    if (items.some((c) => c.sku === p.sku))
      return setQty(p.sku, qtyOf(p.sku) + 1);
    setItems([
      ...items,
      {
        sku: p.sku,
        title: p.title,
        image: p.images[0],
        url: p.url,
        price: (onSale ? p.salePrice : p.price) ?? null,
        currency: p.currency || fallbackCurrency,
        qty: 1,
      },
    ]);
  };

  return {
    items,
    setItems,
    count: items.reduce((n, c) => n + c.qty, 0),
    qtyOf,
    setQty,
    add,
  };
}
