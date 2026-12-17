import type { OrderStatus } from "@/types/enums";
import { Chip } from "@/ui";

export const STATUS_LABELS: Record<OrderStatus, string> = {
  new: "New",
  confirmed: "Confirmed",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled",
};

const STATUS_CLASS: Record<OrderStatus, string> = {
  new: "bg-[#fff4dd] text-[#9a5c00]",
  confirmed: "bg-accent-soft text-accent",
  fulfilled: "bg-ok-soft text-ok",
  cancelled: "bg-idle-soft text-idle",
};

/** An order's status as a dotted chip: new, confirmed, fulfilled or cancelled. */
export function OrderStatusChip({ status }: { status: OrderStatus }) {
  return (
    <Chip dot className={STATUS_CLASS[status]}>
      {STATUS_LABELS[status]}
    </Chip>
  );
}
