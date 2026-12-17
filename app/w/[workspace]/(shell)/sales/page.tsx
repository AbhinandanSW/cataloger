"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState } from "react";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FormError } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { Select } from "@/components/Select/Select";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useOrder, useOrders, useUpdateOrder } from "@/hooks/useOrders";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { OrderSummary } from "@/types/api";
import { ORDER_STATUSES, type OrderStatus } from "@/types/enums";
import { BRAND } from "@/utils/brand";
import { formatPrice, timeAgo } from "@/utils/format";
import { hasEditRights } from "@/utils/roles";
import styles from "./page.module.css";

/**
 * Sales (/w/<ws>/sales): orders readers placed from published flipbooks, newest first.
 * Open an order for its lines and contact details, and move it along: new -> confirmed -> fulfilled.
 */

const STATUS_LABELS: Record<OrderStatus, string> = {
  new: "New",
  confirmed: "Confirmed",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled",
};

export default function SalesPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Sales />
    </Suspense>
  );
}

function Sales() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [q, setQ] = useState("");
  const term = useDebouncedValue(q.trim(), 250);
  const orders = useOrders(ws, { status: status || undefined, q: term || undefined });
  const [openId, setOpenId] = useState<string | null>(null);

  const counts = orders.data?.pages[0]?.counts;
  const all = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
  const rows = orders.data?.pages.flatMap((p) => p.items) ?? [];
  const totals = rows.reduce<Record<string, number>>((acc, r) => {
    if (r.status !== "cancelled") acc[r.currency] = (acc[r.currency] ?? 0) + r.total;
    return acc;
  }, {});

  return (
    <div className={styles.page}>
      <title>{`Sales · ${workspace.data?.workspace.name ?? BRAND.name}`}</title>
      <PageHeader
        crumbs={workspace.data?.workspace.name}
        title="Sales"
        description="Orders readers placed from your flipbooks' cart, after confirming their email with a code."
      />

      {counts && all === 0 && !term ? (
        <EmptyState title="No orders yet" action={<Link href={`/w/${ws}`}>Go to publications</Link>}>
          Share a published flipbook (a short link works well). When readers add products to the cart and place an order, it
          appears here and they get a confirmation email.
        </EmptyState>
      ) : (
        <>
          <div className={styles.toolbar}>
            <div className={styles.chips} role="group" aria-label="Filter by status">
              <button type="button" aria-pressed={status === ""} onClick={() => setStatus("")}>
                All <span>{all}</span>
              </button>
              {ORDER_STATUSES.map((s) => (
                <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
                  {STATUS_LABELS[s]} <span>{counts?.[s] ?? 0}</span>
                </button>
              ))}
            </div>
            <input
              type="search"
              className={styles.search}
              placeholder="Order number, email or name…"
              aria-label="Search orders"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          {counts && counts.new > 0 && status === "" && (
            <p className={styles.attention}>
              <b>{counts.new}</b> new {counts.new === 1 ? "order is" : "orders are"} waiting. Open one to see what the customer
              wants, then contact them and mark it Confirmed.
            </p>
          )}

          <FormError error={orders.error} />

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Catalog</th>
                  <th className={styles.num}>Items</th>
                  <th className={styles.num}>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <OrderRow key={o.id} order={o} onOpen={() => setOpenId(o.id)} />
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={4} className={styles.muted}>
                      {rows.length} {rows.length === 1 ? "order" : "orders"} shown, cancelled ones not counted
                    </td>
                    <td className={styles.num}>
                      {Object.entries(totals).map(([cur, sum]) => (
                        <b key={cur}>{formatPrice(sum, cur)}</b>
                      ))}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
            {orders.data && rows.length === 0 && <p className={styles.emptyRow}>No orders match.</p>}
          </div>
          {orders.hasNextPage && (
            <button type="button" className={styles.more} onClick={() => orders.fetchNextPage()} disabled={orders.isFetchingNextPage}>
              {orders.isFetchingNextPage ? "Loading…" : "Show more orders"}
            </button>
          )}

          <p className={styles.apiNote}>
            To copy orders to your shop, ERP or CRM, use an API key: <code>GET /api/v1/workspaces/{ws}/orders?unsynced=1</code>,
            then <code>PATCH /api/v1/orders/:id</code> with <code>{`{ "externalId": "…", "synced": true }`}</code>. Keys are in{" "}
            <Link href={`/w/${ws}/settings?tab=api`}>Settings</Link>.
          </p>
        </>
      )}

      {openId && <OrderDialog ws={ws} id={openId} canEdit={hasEditRights(workspace.data?.role)} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`${styles.badge} ${styles[`s_${status}`]}`}>{STATUS_LABELS[status]}</span>;
}

function OrderRow({ order: o, onOpen }: { order: OrderSummary; onOpen: () => void }) {
  return (
    <tr className={styles.row} onClick={onOpen}>
      <td>
        <span className={styles.orderCell}>
          <button type="button" className={styles.number} onClick={onOpen}>
            {o.number}
          </button>
          <small title={new Date(o.createdAt).toLocaleString()}>{timeAgo(new Date(o.createdAt))}</small>
        </span>
      </td>
      <td>
        <span className={styles.customer}>
          {o.name && <b>{o.name}</b>}
          <span>{o.email}</span>
        </span>
      </td>
      <td className={styles.muted}>{o.publicationName}</td>
      <td className={styles.num}>{o.itemCount}</td>
      <td className={styles.num}>
        <b>{formatPrice(o.total, o.currency)}</b>
      </td>
      <td>
        <StatusBadge status={o.status} />
      </td>
    </tr>
  );
}

function OrderDialog({ ws, id, canEdit, onClose }: { ws: string; id: string; canEdit: boolean; onClose: () => void }) {
  const order = useOrder(id);
  const update = useUpdateOrder(ws);
  const o = order.data;

  return (
    <Modal open title={o ? `Order ${o.number}` : "Order"} onClose={onClose} width={640}>
      {!o ? (
        <p className={styles.muted}>{order.error ? "Could not load this order." : "Loading…"}</p>
      ) : (
        <div className={styles.detail}>
          <div className={styles.detailHead}>
            <StatusBadge status={o.status} />
            <span className={styles.muted}>
              {new Date(o.createdAt).toLocaleString()} · from <b>{o.publicationName}</b>
            </span>
          </div>

          <ul className={styles.lines}>
            {o.items.map((i) => (
              <li key={i.sku}>
                {i.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product image from the feed
                  <img src={i.image} alt="" />
                ) : (
                  <span className={styles.noImg} />
                )}
                <span className={styles.lineInfo}>
                  <b>
                    {i.url ? (
                      <a href={i.url} target="_blank" rel="noreferrer">
                        {i.title}
                      </a>
                    ) : (
                      i.title
                    )}
                  </b>
                  <small>
                    <code>{i.sku}</code> · {i.qty} × {formatPrice(i.price, o.currency)}
                  </small>
                </span>
                <b className={styles.num}>{formatPrice((i.price ?? 0) * i.qty, o.currency)}</b>
              </li>
            ))}
          </ul>
          <div className={styles.total}>
            <span>
              Total · {o.itemCount} {o.itemCount === 1 ? "item" : "items"}
            </span>
            <b>{formatPrice(o.total, o.currency)}</b>
          </div>

          <dl className={styles.contact}>
            <div>
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${o.email}`}>{o.email}</a> <small className={styles.verified}>✓ confirmed with a code</small>
              </dd>
            </div>
            {o.name && (
              <div>
                <dt>Name</dt>
                <dd>{o.name}</dd>
              </div>
            )}
            {o.phone && (
              <div>
                <dt>Phone</dt>
                <dd>
                  <a href={`tel:${o.phone}`}>{o.phone}</a>
                </dd>
              </div>
            )}
            {o.note && (
              <div>
                <dt>Note</dt>
                <dd className={styles.note}>{o.note}</dd>
              </div>
            )}
            <div>
              <dt>Synced</dt>
              <dd>
                {o.syncedAt
                  ? `${timeAgo(new Date(o.syncedAt))}${o.externalId ? ` · ${o.externalId}` : ""}`
                  : "Not copied to another system yet"}
              </dd>
            </div>
          </dl>

          {canEdit && (
            <div className={styles.statusRow}>
              <span>Status</span>
              <Select
                ariaLabel="Order status"
                value={o.status}
                disabled={update.isPending}
                onChange={(status) => update.mutate({ id: o.id, status })}
                options={ORDER_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
              />
            </div>
          )}
          <FormError error={update.error} />
        </div>
      )}
    </Modal>
  );
}
