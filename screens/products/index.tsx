"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/empty_state";
import { FormError } from "@/components/form_error";
import { ProductsHeader } from "@/components/products_header";
import { StudioPage } from "@/components/studio_page";
import { has_admin_rights } from "@/common/roles";
import { useDebouncedValue } from "@/hooks/use_debounced_value";
import { useFeeds, useProducts } from "@/hooks/queries/use_feeds";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { SearchInput, Select, button_class } from "@/ui";
import { ProductsTable } from "./products_table";

type Status = "active" | "inactive" | "all";

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "active", label: "In the feed" },
  { value: "inactive", label: "Removed from the feed" },
  { value: "all", label: "All products" },
];

/** The table shows at most this many; a full page reads "200+". */
const LIMIT = 200;

/** Every product from the workspace's feeds, searchable by name or SKU. */
export function ProductsScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const feeds = useFeeds(ws);
  const [search, set_search] = useState("");
  const [feed, set_feed] = useState("");
  const [status, set_status] = useState<Status>("active");
  const term = useDebouncedValue(search.trim(), 250);
  const products = useProducts(ws, { q: term, feed: feed || undefined, active: status, limit: LIMIT });
  const count = products.data?.length;

  return (
    <StudioPage>
      <title>{`Products · ${workspace.data?.workspace.name ?? "WizCatalog"}`}</title>
      <ProductsHeader ws={ws} workspaceName={workspace.data?.workspace.name} tab="products" description="Products come from your feeds. Product hotspots show their live price, stock and photos." />

      {feeds.data?.length === 0 ? (
        <EmptyState
          title="No product feed yet"
          action={
            has_admin_rights(workspace.data?.role) && (
              <Link href={`/w/${ws}/products/feeds/new`} className={button_class({ variant: "primary" })}>
                Connect a feed
              </Link>
            )
          }
        >
          Connect a TSV, CSV or XML feed (for example your Google Shopping feed) to show prices and stock in your flipbooks.
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2.5">
            <SearchInput placeholder="Search by name or SKU…" aria-label="Search products" value={search} onChange={(event) => set_search(event.target.value)} className="w-full sm:w-[300px]" />
            <Select
              className="w-full sm:w-[200px]"
              ariaLabel="Feed"
              value={feed}
              onChange={set_feed}
              options={[{ value: "", label: "All feeds" }, ...(feeds.data ?? []).map((item) => ({ value: item.id, label: item.name }))]}
            />
            <Select className="w-full sm:w-[200px]" ariaLabel="Status" value={status} onChange={set_status} options={STATUS_OPTIONS} />
            {count !== undefined && <span className="ml-auto text-sm text-muted">{`${count}${count === LIMIT ? "+" : ""} products`}</span>}
          </div>

          <FormError error={products.error} />
          {products.data && <ProductsTable products={products.data} />}
        </>
      )}
    </StudioPage>
  );
}
