"use client";

import { format_price } from "@/common/format";
import type { ProductCard } from "@/types/api";
import { CartControl } from "../cart_control";
import { useViewerProducts } from "../hooks/use_viewer_products";
import { Price, StockBadge } from "../reader_ui";
import type { OnScreenProduct } from "../types";

type ProductsOnPagePanelProps = {
  publicationId: string;
  currency: string;
  items: OnScreenProduct[];
  qtyOf: (sku: string) => number;
  onSetQty: (sku: string, qty: number) => void;
  onOpen: (item: OnScreenProduct) => void;
  /** Leave out when the workspace's own cart code handles orders. */
  onAdd?: (product: ProductCard) => void;
};

/** Every product with a hotspot on the pages on screen, with live price, stock and Add to cart. */
export function ProductsOnPagePanel({ publicationId, currency, items, qtyOf, onSetQty, onOpen, onAdd }: ProductsOnPagePanelProps) {
  const products = useViewerProducts(
    publicationId,
    items.map((item) => item.sku),
  );

  if (items.length === 0) return <p className="text-sm text-reader-muted">No product hotspots on these pages. Turn the page to see more.</p>;

  const by_sku = new Map((products.data ?? []).map((product) => [product.sku, product]));

  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {items.map((item) => {
        const product = by_sku.get(item.sku);
        const product_currency = product?.currency || currency;
        const on_sale = product?.salePrice != null && product.price != null && product.salePrice < product.price;

        return (
          <li key={item.sku} className="flex flex-col gap-2.5 rounded-[10px] border border-reader-line bg-reader-panel p-2.5">
            <button
              type="button"
              onClick={() => onOpen(item)}
              aria-label={`View ${product?.title ?? item.sku}`}
              className="group/card grid cursor-pointer grid-cols-[72px_1fr] items-start gap-3 border-0 bg-transparent p-0 text-left text-reader-ink"
            >
              <span className="relative size-[72px] overflow-hidden rounded-md bg-reader-bg">
                {product?.images[0] && (
                  // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
                  <img src={product.images[0]} alt="" className="block size-full object-cover" />
                )}
                <span className="absolute bottom-1 left-1 rounded-full bg-[rgba(0,0,0,0.75)] px-1.5 py-px text-[10px] font-semibold text-white">p. {item.page}</span>
              </span>

              <span className="flex min-w-0 flex-col gap-1">
                <b className="line-clamp-2 text-[13.5px] leading-[1.3] group-hover/card:text-reader-accent">{product?.title ?? (products.isPending ? "Loading…" : item.sku)}</b>
                {product ? (
                  <Price price={format_price(product.price, product_currency)} sale={on_sale ? format_price(product.salePrice, product_currency) : undefined} />
                ) : (
                  !products.isPending && <small className="text-sm text-reader-muted">Not in the product feed</small>
                )}
                {product && <StockBadge product={product} />}
              </span>
            </button>

            {onAdd && product && <CartControl product={product} qty={qtyOf(item.sku)} onAdd={() => onAdd(product)} onSetQty={(qty) => onSetQty(item.sku, qty)} size="sm" />}
          </li>
        );
      })}
    </ul>
  );
}
