import type { ReactNode } from "react";
import { PageHeader } from "@/components/page_header";

type ProductsHeaderProps = { ws: string; workspaceName?: string; tab: "products" | "feeds"; description: string; actions?: ReactNode };

/** The heading shared by the Products and Feeds tabs. */
export function ProductsHeader({ ws, workspaceName, tab, description, actions }: ProductsHeaderProps) {
  const base = `/w/${ws}/products`;

  return (
    <PageHeader
      crumbs={workspaceName}
      title="Products"
      description={description}
      actions={actions}
      tabs={[
        { href: base, label: "Products", active: tab === "products" },
        { href: `${base}/feeds`, label: "Feeds", active: tab === "feeds" },
      ]}
    />
  );
}
