import { format_price } from "@/common/format";
import type { PlacedOrder } from "@/types/api";
import { CtaButton } from "../../reader_ui";

/** After checkout: the order number, or a note that a preview sends nothing. */
export function OrderDone({ order, onContinue }: { order: PlacedOrder | null; onContinue: () => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      {order ? (
        <>
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-reader-accent text-xl font-bold text-white">
            ✓
          </span>
          <b>Thank you! Your order is placed.</b>
          <p className="text-reader-muted">
            Order <span className="font-mono text-lg font-semibold tracking-[0.04em] text-reader-ink">{order.number}</span>
          </p>
          <p className="text-sm text-reader-muted">
            {order.itemCount} {order.itemCount === 1 ? "item" : "items"} · {format_price(order.total, order.currency)}. A confirmation is on its way to <b>{order.email}</b>. The shop will
            contact you about payment and delivery.
          </p>
        </>
      ) : (
        <>
          <b>Order placed (preview)</b>
          <p className="text-sm text-reader-muted">This is a draft preview, so nothing was sent. Readers of the published catalog place real orders.</p>
        </>
      )}
      <CtaButton onClick={onContinue}>Continue browsing</CtaButton>
    </div>
  );
}
