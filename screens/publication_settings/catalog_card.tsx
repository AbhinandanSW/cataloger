"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { SectionCard } from "@/components/section_card";
import { useRebuildCatalog } from "@/hooks/queries/use_catalogs";
import { is_converting } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { CATALOG_LAYOUT_LABELS, type CatalogProducts, type CatalogRecipe } from "@/types/catalog";
import { Button } from "@/ui";
import { ActionRow } from "./action_row";

/** "Category “Shoes” · Brand “Acme”", or the count of picked SKUs. */
function describe_products(products: CatalogProducts) {
  if (products.mode === "skus") return `${products.skus.length} picked SKUs`;
  const filters = [products.category && `Category “${products.category}”`, products.brand && `Brand “${products.brand}”`, products.q && `Matching “${products.q}”`];
  return filters.filter(Boolean).join(" · ") || "All products";
}

/** For catalogs built from the product feed: what is in it, and rebuilding with fresh products and prices. */
export function CatalogCard({ ws, publication, recipe, canEdit }: { ws: string; publication: PublicationDetail; recipe: CatalogRecipe; canEdit: boolean }) {
  const rebuild = useRebuildCatalog(ws, publication.id);
  const [confirming, set_confirming] = useState(false);
  const busy = is_converting(publication) || rebuild.isPending;

  return (
    <SectionCard id="catalog" title="Catalog" description="Built from your product feed. Rebuild it to bring in new products, prices and pictures." className="scroll-mt-4">
      <ol className="m-0 flex list-none flex-col rounded-md border border-line p-0">
        {recipe.sections.map((section, index) => (
          <li key={section.id} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-2 border-b border-line px-3.5 py-2.5 last:border-b-0">
            <span className="row-span-2 text-sm font-bold text-accent">{String(index + 1).padStart(2, "0")}</span>
            <b>{section.title}</b>
            <small className="text-[12.5px] text-muted">
              {describe_products(section.products)} · {CATALOG_LAYOUT_LABELS[section.layout].label}
            </small>
          </li>
        ))}
      </ol>

      {canEdit && (
        <ActionRow title="Rebuild from the feed" description="Makes the pages again with today’s products and prices. Hotspots you changed by hand on these pages are replaced.">
          <Button disabled={busy} onClick={() => set_confirming(true)}>
            <RefreshCw size={15} aria-hidden="true" /> {busy ? "Building…" : "Rebuild"}
          </Button>
        </ActionRow>
      )}
      <FormError error={rebuild.error} />

      <Modal
        open={confirming}
        title="Rebuild this catalog?"
        onClose={() => set_confirming(false)}
        footer={
          <>
            <Button onClick={() => set_confirming(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                set_confirming(false);
                rebuild.mutate(undefined);
              }}
            >
              Rebuild
            </Button>
          </>
        }
      >
        <p className="text-muted">The pages are made again from the feed. Readers keep seeing the published version until you publish again.</p>
      </Modal>
    </SectionCard>
  );
}
