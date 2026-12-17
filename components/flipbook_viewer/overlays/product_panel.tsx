"use client";

import { useEffect } from "react";
import { cn } from "@/common/cn";
import { formatPrice } from "@/common/format";
import type { ProductCard } from "@/types/api";
import { CartControl } from "../cart_control";
import { useViewerProducts } from "../hooks/use_viewer_products";
import { CtaLink, Price, ReaderIconButton, StockBadge, TextButton } from "../reader_ui";
import type { SavedItem } from "../types";

type ProductPanelProps = {
  publicationId: string;
  currency: string;
  skus: string[];
  /** side: a panel beside the pages · modal: a large view over the catalog */
  variant: "side" | "modal";
  saved: SavedItem[];
  onSave: (item: SavedItem) => void;
  /** The built-in cart; left out when the workspace's custom code runs the cart. */
  onAdd?: (product: ProductCard) => void;
  qtyOf: (sku: string) => number;
  onSetQty: (sku: string, qty: number) => void;
  onOpenCart: () => void;
  onClose: () => void;
  onTrack: (sku: string, type: "product" | "cta") => void;
};

/** Details of the products behind a product hotspot. */
export function ProductPanel({ publicationId, currency, skus, variant, saved, onSave, onAdd, qtyOf, onSetQty, onOpenCart, onClose, onTrack }: ProductPanelProps) {
  const products = useViewerProducts(publicationId, skus);
  const by_sku = new Map((products.data ?? []).map((product) => [product.sku, product]));
  const modal = variant === "modal";

  useEffect(() => {
    skus.forEach((sku) => onTrack(sku, "product"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened hotspot
  }, [skus.join(",")]);

  const image_class = cn("aspect-square w-full rounded-sm bg-[#f1f3f5] object-contain", modal && "min-[761px]:row-span-8");
  const product_class = cn("flex flex-col gap-2", modal && "min-[761px]:grid min-[761px]:grid-cols-2 min-[761px]:items-start min-[761px]:gap-x-7 min-[761px]:gap-y-2.5");
  const title_class = cn("m-0 text-lg", modal && "min-[761px]:text-[22px]");

  return (
    <>
      {modal && <button type="button" aria-label="Close" onClick={onClose} className="fixed inset-0 z-40 cursor-pointer border-0 bg-[rgba(15,36,26,0.55)]" />}

      <aside
        aria-label="Products"
        role={modal ? "dialog" : undefined}
        className={cn(
          "flex flex-col overflow-hidden bg-white text-reader-ink",
          modal
            ? "fixed inset-x-0 bottom-0 z-41 max-h-[90vh] rounded-t-2xl shadow-[0_30px_80px_rgba(0,0,0,0.35)] min-[761px]:inset-auto min-[761px]:left-1/2 min-[761px]:top-1/2 min-[761px]:max-h-[calc(100vh-48px)] min-[761px]:w-[min(880px,calc(100vw-32px))] min-[761px]:-translate-1/2 min-[761px]:rounded-2xl"
            : "absolute inset-x-0 bottom-0 z-5 max-h-3/4 rounded-t-xl border-l border-reader-line min-[761px]:static min-[761px]:max-h-none min-[761px]:w-80 min-[761px]:flex-none min-[761px]:rounded-none",
        )}
      >
        <div className="flex items-center justify-between border-b border-[#e6e9ec] px-3.5 py-3">
          <b>{skus.length > 1 ? `${skus.length} products` : "Product"}</b>
          <ReaderIconButton onClick={onClose} aria-label="Close" className="border-[#dde2e7]">
            ×
          </ReaderIconButton>
        </div>

        {products.isPending && <p className="px-3.5 pt-3 text-sm text-reader-muted">Loading…</p>}

        <div className={cn("flex flex-1 flex-col gap-[22px] overflow-y-auto p-3.5", modal && "min-[761px]:px-6 min-[761px]:pb-6 min-[761px]:pt-5")}>
          {skus.map((sku) => {
            const product = by_sku.get(sku);

            if (!product) {
              return (
                <div key={sku} className={product_class}>
                  <div className={image_class} />
                  <h4 className={title_class}>Product {sku}</h4>
                  <p className="text-sm text-[#5a6777]">Details appear here once the product feed is connected.</p>
                </div>
              );
            }

            const product_currency = product.currency || currency;
            const on_sale = product.salePrice != null && product.price != null && product.salePrice < product.price;
            const is_saved = saved.some((item) => item.sku === sku);
            const qty = qtyOf(sku);

            return (
              <div key={sku} className={product_class}>
                {product.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
                  <img src={product.images[0]} alt={product.title} className={image_class} />
                ) : (
                  <div className={image_class} />
                )}
                <h4 className={title_class}>{product.title}</h4>
                <div className="flex flex-wrap items-baseline gap-2">
                  <Price price={formatPrice(product.price, product_currency)} sale={on_sale ? formatPrice(product.salePrice, product_currency) : undefined} size={modal ? "xl" : "lg"} />
                  {product.availability && <StockBadge product={product} />}
                </div>
                {product.description && <p className="m-0 text-sm text-[#4b5866]">{product.description}</p>}

                {onAdd && (
                  <div className="flex flex-col gap-1.5">
                    <CartControl product={product} qty={qty} onAdd={() => onAdd(product)} onSetQty={(next) => onSetQty(sku, next)} />
                    {qty > 0 && <TextButton onClick={onOpenCart}>View cart</TextButton>}
                  </div>
                )}

                {product.url && (
                  <CtaLink href={product.url} target="_blank" rel="noreferrer" secondary={Boolean(onAdd)} onClick={() => onTrack(sku, "cta")}>
                    View in shop
                  </CtaLink>
                )}

                <button
                  type="button"
                  aria-pressed={is_saved}
                  onClick={() => onSave({ sku, title: product.title, image: product.images[0], url: product.url })}
                  className="cursor-pointer rounded-sm border border-[#cfd6dd] bg-white p-[9px] text-sm font-medium text-reader-ink"
                >
                  {is_saved ? "♥ Saved" : "♡ Save"}
                </button>
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}
