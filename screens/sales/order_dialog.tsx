"use client";

import type { ReactNode } from "react";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { format_price, time_ago } from "@/common/format";
import { useOrder, useUpdateOrder } from "@/hooks/queries/use_orders";
import type { OrderDetail } from "@/types/api";
import { ORDER_STATUSES } from "@/types/enums";
import { Select } from "@/ui";
import { OrderStatusChip, STATUS_LABELS } from "./order_status";

type OrderDialogProps = { ws: string; id: string; canEdit: boolean; onClose: () => void };

/** One order: its lines, the customer's contact details, and its status. */
export function OrderDialog({ ws, id, canEdit, onClose }: OrderDialogProps) {
  const order = useOrder(id);
  const update = useUpdateOrder(ws);
  const data = order.data;

  return (
    <Modal open title={data ? `Order ${data.number}` : "Order"} onClose={onClose} width={640}>
      {!data ? (
        <p className="text-muted">{order.error ? "Could not load this order." : "Loading…"}</p>
      ) : (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <OrderStatusChip status={data.status} />
            <span className="text-muted">
              {new Date(data.createdAt).toLocaleString()} · from <b>{data.publicationName}</b>
            </span>
          </div>

          <OrderLines order={data} />
          <OrderContact order={data} />

          {canEdit && (
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted">Status</span>
              <Select
                ariaLabel="Order status"
                value={data.status}
                disabled={update.isPending}
                onChange={(status) => update.mutate({ id: data.id, status })}
                options={ORDER_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] }))}
              />
            </div>
          )}
          <FormError error={update.error} />
        </div>
      )}
    </Modal>
  );
}

function OrderLines({ order }: { order: OrderDetail }) {
  return (
    <>
      <ul className="m-0 flex list-none flex-col rounded-md border border-line p-0">
        {order.items.map((item) => (
          <li key={item.sku} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0">
            {item.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- product image from the feed
              <img src={item.image} alt="" className="size-11 flex-none rounded-sm bg-surface-2 object-cover" />
            ) : (
              <span className="size-11 flex-none rounded-sm bg-surface-2" />
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <b>
                {item.url ? (
                  <a href={item.url} target="_blank" rel="noreferrer" className="text-inherit">
                    {item.title}
                  </a>
                ) : (
                  item.title
                )}
              </b>
              <small className="text-muted">
                <code>{item.sku}</code> · {item.qty} × {format_price(item.price, order.currency)}
              </small>
            </span>
            <b className="whitespace-nowrap tabular-nums">{format_price((item.price ?? 0) * item.qty, order.currency)}</b>
          </li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between text-[15px]">
        <span className="text-sm text-muted">
          Total · {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
        </span>
        <b>{format_price(order.total, order.currency)}</b>
      </div>
    </>
  );
}

function OrderContact({ order }: { order: OrderDetail }) {
  const rows: [string, ReactNode][] = [
    [
      "Email",
      <>
        <a href={`mailto:${order.email}`}>{order.email}</a> <small className="text-xs text-ok">✓ confirmed with a code</small>
      </>,
    ],
  ];
  if (order.name) rows.push(["Name", order.name]);
  if (order.phone) rows.push(["Phone", <a key="phone" href={`tel:${order.phone}`}>{order.phone}</a>]);
  if (order.note) rows.push(["Note", <span key="note" className="whitespace-pre-wrap">{order.note}</span>]);
  rows.push(["Synced", order.syncedAt ? `${time_ago(new Date(order.syncedAt))}${order.externalId ? ` · ${order.externalId}` : ""}` : "Not copied to another system yet"]);

  return (
    <dl className="m-0 grid gap-2 rounded-md bg-surface-2 p-3">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[80px_minmax(0,1fr)] gap-2.5">
          <dt className="text-[12.5px] text-muted">{label}</dt>
          <dd className="m-0 [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
