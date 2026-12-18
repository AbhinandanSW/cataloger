"use client";

import { useState } from "react";
import type { ProductCard } from "@/types/api";
import type { CartItem, SavedItem } from "../types";

/**
 * Lists kept in this browser only (localStorage), one per publication: saved products (♡) and
 * the reader's built-in cart.
 */

function useLocalList<T>(key: string): [T[], (items: T[]) => void] {
  const [items, set_items] = useState<T[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      return [];
    }
  });

  const save = (next: T[]) => {
    set_items(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Private mode or storage full: the list lasts until the tab closes.
    }
  };

  return [items, save];
}

export function useSaved(publication_id: string) {
  return useLocalList<SavedItem>(`fb_saved_${publication_id}`);
}

/** The built-in cart, used when the workspace has no cart code of its own. */
export function useCart(publication_id: string, fallback_currency: string) {
  const [items, set_items] = useLocalList<CartItem>(`fb_cart_${publication_id}`);

  const qty_of = (sku: string) => items.find((item) => item.sku === sku)?.qty ?? 0;

  /** Sets a quantity; 0 removes the product. */
  const set_qty = (sku: string, qty: number) =>
    set_items(qty <= 0 ? items.filter((item) => item.sku !== sku) : items.map((item) => (item.sku === sku ? { ...item, qty } : item)));

  /** Adds one, at the sale price when there is one. */
  const add = (product: ProductCard) => {
    if (items.some((item) => item.sku === product.sku)) return set_qty(product.sku, qty_of(product.sku) + 1);

    const on_sale = product.salePrice != null && product.price != null && product.salePrice < product.price;
    set_items([
      ...items,
      {
        sku: product.sku,
        title: product.title,
        image: product.images[0],
        url: product.url,
        price: (on_sale ? product.salePrice : product.price) ?? null,
        currency: product.currency || fallback_currency,
        qty: 1,
      },
    ]);
  };

  return { items, setItems: set_items, count: items.reduce((sum, item) => sum + item.qty, 0), qtyOf: qty_of, setQty: set_qty, add };
}
