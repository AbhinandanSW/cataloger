"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api_fetch } from "@/common/api_client";
import { cn } from "@/common/cn";
import { format_price } from "@/common/format";
import { useDebouncedValue } from "@/hooks/use_debounced_value";
import { useProducts } from "@/hooks/queries/use_feeds";
import type { ProductCard } from "@/types/api";
import { Button, Input } from "@/ui";
import { PanelField, ROW_CLASS, RowButtons, swap } from "./properties/field";

const PHOTO_CLASS = "size-[34px] flex-none rounded-md bg-accent-soft object-cover";

/**
 * Product picker of a product hotspot: the chosen SKUs as an ordered list with names and
 * photos, and a search box that suggests products from the workspace's feeds.
 */
export function ProductSkus({ skus, on_change }: { skus: string[]; on_change: (skus: string[]) => void }) {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  // Names and photos for the rows (one request for all SKUs on the hotspot).
  const cards = useQuery({
    queryKey: ["editor-products", id, skus],
    queryFn: () => api_fetch<ProductCard[]>("/v/products/resolve", { method: "POST", body: { publicationId: id, skus } }),
    enabled: skus.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const card_by_sku = new Map((cards.data ?? []).map((card) => [card.sku, card]));
  const [value, set_value] = useState("");
  const [active, set_active] = useState(0);
  const term = useDebouncedValue(value.trim(), 200);
  const results = useProducts(ws, { q: term, limit: 8 }, term.length >= 2);
  const suggestions = (term.length >= 2 ? (results.data ?? []) : []).filter((product) => !skus.includes(product.sku));

  const add_skus = (list: string[]) => {
    if (list.length) on_change([...new Set([...skus, ...list])]);
    set_value("");
    set_active(0);
  };
  const add_typed = () =>
    add_skus(
      value
        .split(/[,\s]+/)
        .map((sku) => sku.trim())
        .filter(Boolean),
    );

  const handle_key = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" && suggestions.length) {
      event.preventDefault();
      set_active((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp" && suggestions.length) {
      event.preventDefault();
      set_active((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (suggestions[active]) add_skus([suggestions[active].sku]);
      else add_typed();
    }
  };

  return (
    <PanelField
      label={
        <>
          Products{skus.length > 1 && <small className="text-xs font-normal text-muted"> · {skus.length} in one hotspot, shown together</small>}
        </>
      }
      hint="Pick from your product feed, or type SKUs separated by commas."
    >
      {skus.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {skus.map((sku, index) => {
            const card = card_by_sku.get(sku);
            const missing = cards.isSuccess && !card;
            return (
              <li key={sku} className={cn(ROW_CLASS, missing && "border-warn")} title={missing ? "Not found in your product feeds" : undefined}>
                {card?.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product photo from the feed
                  <img src={card.images[0]} alt="" className={PHOTO_CLASS} />
                ) : (
                  <span className={PHOTO_CLASS} aria-hidden="true" />
                )}
                <span className="flex min-w-0 flex-1 flex-col text-xs">
                  <b className={cn("truncate font-semibold", missing && "text-warn")}>{card?.title ?? (missing ? "Unknown product" : sku)}</b>
                  <code className="text-2xs text-muted">{sku}</code>
                </span>
                <RowButtons
                  move_label={`Move ${sku} up`}
                  remove_label={`Remove ${sku}`}
                  can_move_up={index > 0}
                  on_move_up={() => on_change(swap(skus, index, index - 1))}
                  on_remove={() => on_change(skus.filter((other) => other !== sku))}
                />
              </li>
            );
          })}
        </ul>
      )}
      <div className="relative">
        <div className="flex gap-1.5">
          <Input
            value={value}
            placeholder="Search name or SKU…"
            aria-label="Search products or type a SKU"
            role="combobox"
            aria-controls="sku-suggestions"
            aria-expanded={suggestions.length > 0}
            aria-autocomplete="list"
            onChange={(event) => {
              set_value(event.target.value);
              set_active(0);
            }}
            onKeyDown={handle_key}
          />
          <Button size="md" onClick={add_typed} disabled={!value.trim()}>
            Add
          </Button>
        </div>
        {suggestions.length > 0 && (
          <ul id="sku-suggestions" role="listbox" aria-label="Matching products" className="absolute inset-x-0 top-[calc(100%+4px)] z-20 m-0 list-none rounded-lg border border-line-strong bg-surface p-1 shadow-lg">
            {suggestions.map((product, index) => (
              <li
                key={product.id}
                role="option"
                aria-selected={index === active}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 aria-selected:bg-accent-soft"
                onMouseEnter={() => set_active(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => add_skus([product.sku])}
              >
                {product.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- retailer image URL from the feed
                  <img src={product.image} alt="" className={cn(PHOTO_CLASS, "bg-surface-2")} />
                ) : (
                  <span className={cn(PHOTO_CLASS, "bg-surface-2")} />
                )}
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-[12.5px] font-semibold">{product.title}</b>
                  <small className="text-2xs text-muted">
                    {product.sku} · {format_price(product.salePrice ?? product.price, product.currency)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PanelField>
  );
}
