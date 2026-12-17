import type { HotspotAction } from "@/types/overlay";
import { Checkbox, Select } from "@/ui";
import { ProductSkus } from "../../product_skus";

type ProductAction = Extract<HotspotAction, { type: "product" }>;

/** Settings of a product hotspot: the products, what a click opens, and quick add-to-cart. */
export function ProductFields({ action, on_change }: { action: ProductAction; on_change: (patch: Partial<ProductAction>) => void }) {
  return (
    <>
      <ProductSkus skus={action.skus} on_change={(skus) => on_change({ skus })} />
      <Select
        label="When clicked"
        value={action.open}
        onChange={(open) => on_change({ open })}
        options={[
          { value: "overlay", label: "Side panel", description: "Product details beside the pages" },
          { value: "modal", label: "Full-page view", description: "Large product view over the catalog" },
          { value: "shop", label: "Shop page in a new tab", description: "Opens the product's link" },
        ]}
      />
      <Checkbox
        label="Quick add-to-cart button"
        description={`Shows “+ Add to cart” on the hotspot${action.skus.length > 1 ? " (adds the first product)" : ""}. Readers add it without opening the product.`}
        checked={!!action.quickAdd}
        onChange={(event) => on_change({ quickAdd: event.target.checked })}
      />
    </>
  );
}
