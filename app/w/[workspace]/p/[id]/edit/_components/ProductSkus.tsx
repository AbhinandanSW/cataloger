"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/Button/Button";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useProducts } from "@/hooks/useFeeds";
import type { ProductCard } from "@/types/api";
import { apiFetch } from "@/utils/apiClient";
import { formatPrice } from "@/utils/format";
import styles from "../page.module.css";
import { swap } from "./fields";

/**
 * Product picker for product hotspots: search the feed and order the chosen SKUs.
 */

export function ProductSkus({
  skus,
  onChange,
}: {
  skus: string[];
  onChange: (skus: string[]) => void;
}) {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  // Names and photos for the chips (one request for all SKUs on the hotspot).
  const cards = useQuery({
    queryKey: ["editor-products", id, skus],
    queryFn: () =>
      apiFetch<ProductCard[]>("/v/products/resolve", {
        method: "POST",
        body: { publicationId: id, skus },
      }),
    enabled: skus.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const cardBySku = new Map((cards.data ?? []).map((c) => [c.sku, c]));
  const [value, setValue] = useState("");
  const [active, setActive] = useState(0);
  const term = useDebouncedValue(value.trim(), 200);
  const results = useProducts(ws, { q: term, limit: 8 }, term.length >= 2);
  const suggestions = (term.length >= 2 ? (results.data ?? []) : []).filter(
    (p) => !skus.includes(p.sku),
  );

  const addSkus = (list: string[]) => {
    if (list.length) onChange([...new Set([...skus, ...list])]);
    setValue("");
    setActive(0);
  };
  const addTyped = () =>
    addSkus(
      value
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    );

  return (
    <div className={styles.field}>
      <span>
        Products
        {skus.length > 1 && (
          <small className={styles.muted}>
            {" "}
            · {skus.length} in one hotspot, shown together
          </small>
        )}
      </span>
      {skus.length > 0 && (
        <ul className={styles.productChips}>
          {skus.map((s, i) => {
            const card = cardBySku.get(s);
            const missing = cards.isSuccess && !card;
            return (
              <li
                key={s}
                className={missing ? styles.chipMissing : undefined}
                title={missing ? "Not found in your product feeds" : undefined}
              >
                {card?.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product photo from the feed
                  <img src={card.images[0]} alt="" />
                ) : (
                  <span className={styles.chipImg} aria-hidden="true" />
                )}
                <span className={styles.chipText}>
                  <b>{card?.title ?? (missing ? "Unknown product" : s)}</b>
                  <code>{s}</code>
                </span>
                <span className={styles.chipBtns}>
                  <button
                    type="button"
                    aria-label={`Move ${s} up`}
                    disabled={i === 0}
                    onClick={() => onChange(swap(skus, i, i - 1))}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${s}`}
                    onClick={() => onChange(skus.filter((x) => x !== s))}
                  >
                    ×
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className={styles.skuSearch}>
        <div className={styles.inline}>
          <input
            value={value}
            placeholder="Search name or SKU…"
            aria-label="Search products or type a SKU"
            role="combobox"
            aria-controls="sku-suggestions"
            aria-expanded={suggestions.length > 0}
            aria-autocomplete="list"
            onChange={(e) => {
              setValue(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && suggestions.length) {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, suggestions.length - 1));
              } else if (e.key === "ArrowUp" && suggestions.length) {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (suggestions[active]) addSkus([suggestions[active].sku]);
                else addTyped();
              }
            }}
          />
          <Button size="sm" onClick={addTyped} disabled={!value.trim()}>
            Add
          </Button>
        </div>
        {suggestions.length > 0 && (
          <ul
            id="sku-suggestions"
            className={styles.suggestions}
            role="listbox"
            aria-label="Matching products"
          >
            {suggestions.map((p, i) => (
              <li
                key={p.id}
                role="option"
                aria-selected={i === active}
                className={i === active ? styles.suggestionOn : undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addSkus([p.sku])}
              >
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- retailer image URL from the feed
                  <img src={p.image} alt="" />
                ) : (
                  <span className={styles.noImg} />
                )}
                <span>
                  <b>{p.title}</b>
                  <small>
                    {p.sku} · {formatPrice(p.salePrice ?? p.price, p.currency)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <small>
        Pick from your product feed, or type SKUs separated by commas.
      </small>
    </div>
  );
}
