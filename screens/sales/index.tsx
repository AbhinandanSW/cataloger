"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/empty_state";
import { FormError } from "@/components/form_error";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { BRAND } from "@/common/brand";
import { has_edit_rights } from "@/common/roles";
import { useDebouncedValue } from "@/hooks/use_debounced_value";
import { useOrders } from "@/hooks/queries/use_orders";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import type { OrderStatus } from "@/types/enums";
import { Button, SearchInput } from "@/ui";
import { OrderDialog } from "./order_dialog";
import { OrdersTable } from "./orders_table";
import { StatusFilter } from "./status_filter";

/**
 * Orders readers placed from published flipbooks, newest first. Open an order for its lines and
 * contact details, and move it along: new → confirmed → fulfilled.
 */
export function SalesScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const [status, set_status] = useState<OrderStatus | "">("");
  const [search, set_search] = useState("");
  const term = useDebouncedValue(search.trim(), 250);
  const orders = useOrders(ws, { status: status || undefined, q: term || undefined });
  const [open_id, set_open_id] = useState<string | null>(null);

  const counts = orders.data?.pages[0]?.counts;
  const has_none = counts && Object.values(counts).every((count) => count === 0);
  const rows = orders.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <StudioPage className="gap-4">
      <title>{`Sales · ${workspace.data?.workspace.name ?? BRAND.name}`}</title>
      <PageHeader crumbs={workspace.data?.workspace.name} title="Sales" description="Orders readers placed from your flipbooks' cart, after confirming their email with a code." />

      {has_none && !term ? (
        <EmptyState title="No orders yet" action={<Link href={`/w/${ws}`}>Go to publications</Link>}>
          Share a published flipbook (a short link works well). When readers add products to the cart and place an order, it appears here and they get a confirmation email.
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <StatusFilter value={status} counts={counts} onChange={set_status} />
            <SearchInput placeholder="Order number, email or name…" aria-label="Search orders" value={search} onChange={(event) => set_search(event.target.value)} className="w-full sm:w-[280px]" />
          </div>

          {counts && counts.new > 0 && status === "" && (
            <p className="m-0 rounded-md border border-l-[3px] border-line border-l-gold bg-surface px-3.5 py-2.5 text-muted">
              <b className="text-ink">{counts.new}</b> new {counts.new === 1 ? "order is" : "orders are"} waiting. Open one to see what the customer wants, then contact them and mark it Confirmed.
            </p>
          )}

          <FormError error={orders.error} />
          <OrdersTable orders={rows} onOpen={set_open_id} />
          {orders.data && rows.length === 0 && <p className="p-7 text-center text-muted">No orders match.</p>}

          {orders.hasNextPage && (
            <Button className="self-center" onClick={() => orders.fetchNextPage()} disabled={orders.isFetchingNextPage}>
              {orders.isFetchingNextPage ? "Loading…" : "Show more orders"}
            </Button>
          )}

          <p className="mt-1 text-[12.5px] leading-[1.7] text-muted">
            To copy orders to your shop, ERP or CRM, use an API key: <code>GET /api/v1/workspaces/{ws}/orders?unsynced=1</code>, then <code>PATCH /api/v1/orders/:id</code> with{" "}
            <code>{`{ "externalId": "…", "synced": true }`}</code>. Keys are in <Link href={`/w/${ws}/settings?tab=api`}>Settings</Link>.
          </p>
        </>
      )}

      {open_id && <OrderDialog ws={ws} id={open_id} canEdit={has_edit_rights(workspace.data?.role)} onClose={() => set_open_id(null)} />}
    </StudioPage>
  );
}
