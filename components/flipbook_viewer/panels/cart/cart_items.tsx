import { format_price } from "@/common/format";
import { ProductThumb } from "../../reader_ui";
import type { CartItem } from "../../types";

const STEP_CLASS = "size-[26px] cursor-pointer border-0 bg-reader-bg text-[15px] text-reader-ink";

/** The cart's lines, each with − qty + and its total. */
export function CartItems({ items, onSetQty }: { items: CartItem[]; onSetQty: (sku: string, qty: number) => void }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {items.map((item) => (
        <li key={item.sku} className="grid grid-cols-[44px_1fr_auto] items-start gap-2.5 text-sm">
          <ProductThumb src={item.image} size={44} />
          <span className="flex min-w-0 flex-col gap-[3px]">
            <b className="text-sm">{item.title}</b>
            <small className="text-reader-muted">{format_price(item.price, item.currency)}</small>
            <span role="group" aria-label={`Quantity of ${item.title}`} className="inline-flex items-center self-start overflow-hidden rounded-sm border border-reader-line">
              <button type="button" onClick={() => onSetQty(item.sku, item.qty - 1)} aria-label="One less" className={STEP_CLASS}>
                −
              </button>
              <span className="min-w-7 text-center tabular-nums">{item.qty}</span>
              <button type="button" onClick={() => onSetQty(item.sku, item.qty + 1)} aria-label="One more" className={STEP_CLASS}>
                +
              </button>
            </span>
          </span>
          <b className="tabular-nums">{format_price((item.price ?? 0) * item.qty, item.currency)}</b>
        </li>
      ))}
    </ul>
  );
}
