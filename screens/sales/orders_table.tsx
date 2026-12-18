import { format_price, time_ago } from "@/common/format";
import type { OrderSummary } from "@/types/api";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui";
import { OrderStatusChip } from "./order_status";

/** Orders newest first. A row opens the order; the totals leave cancelled orders out. */
export function OrdersTable({ orders, onOpen }: { orders: OrderSummary[]; onOpen: (id: string) => void }) {
  const totals = orders.reduce<Record<string, number>>((sums, order) => {
    if (order.status !== "cancelled") sums[order.currency] = (sums[order.currency] ?? 0) + order.total;
    return sums;
  }, {});

  return (
    <Table>
      <TableHead>
        <TableRow>
          <TableHeader>Order</TableHeader>
          <TableHeader>Customer</TableHeader>
          <TableHeader>Catalog</TableHeader>
          <TableHeader align="right">Items</TableHeader>
          <TableHeader align="right">Total</TableHeader>
          <TableHeader>Status</TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {orders.map((order) => (
          <TableRow key={order.id} onClick={() => onOpen(order.id)} className="cursor-pointer [tbody_&]:hover:bg-accent-soft">
            <TableCell>
              <span className="flex flex-col gap-px">
                <button
                  type="button"
                  onClick={() => onOpen(order.id)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-left font-mono text-[13.5px] font-semibold tracking-[0.02em] text-ink focus-visible:rounded-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {order.number}
                </button>
                <small title={new Date(order.createdAt).toLocaleString()} className="text-xs text-faint">
                  {time_ago(new Date(order.createdAt))}
                </small>
              </span>
            </TableCell>
            <TableCell>
              <span className="flex min-w-0 flex-col">
                {order.name && <b>{order.name}</b>}
                <span className="text-muted">{order.email}</span>
              </span>
            </TableCell>
            <TableCell className="text-muted">{order.publicationName}</TableCell>
            <TableCell align="right">{order.itemCount}</TableCell>
            <TableCell align="right" className="whitespace-nowrap">
              <b>{format_price(order.total, order.currency)}</b>
            </TableCell>
            <TableCell>
              <OrderStatusChip status={order.status} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      {orders.length > 0 && (
        <tfoot className="border-t border-line bg-surface-2 text-sm">
          <tr>
            <TableCell colSpan={4} className="text-muted">
              {orders.length} {orders.length === 1 ? "order" : "orders"} shown, cancelled ones not counted
            </TableCell>
            <TableCell align="right" className="whitespace-nowrap">
              {Object.entries(totals).map(([currency, sum]) => (
                <b key={currency} className="block">
                  {format_price(sum, currency)}
                </b>
              ))}
            </TableCell>
            <td />
          </tr>
        </tfoot>
      )}
    </Table>
  );
}
