import { cn } from "@/common/cn";
import { format_price } from "@/common/format";
import type { ProductListItem } from "@/types/api";
import { Chip, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui";

/** Feed products with their live price and stock. Products dropped from the feed are dimmed. */
export function ProductsTable({ products }: { products: ProductListItem[] }) {
  return (
    <div className="flex flex-col">
      <Table>
        <TableHead>
          <TableRow>
            <TableHeader>Product</TableHeader>
            <TableHeader>SKU</TableHeader>
            <TableHeader align="right">Price</TableHeader>
            <TableHeader>Stock</TableHeader>
            <TableHeader>Feed</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {products.map((product) => (
            <TableRow key={product.id} className={cn(!product.active && "[&>td]:opacity-55")}>
              <TableCell>
                <ProductName product={product} />
              </TableCell>
              <TableCell>
                <code className="whitespace-nowrap">{product.sku}</code>
              </TableCell>
              <TableCell align="right" className="whitespace-nowrap">
                <ProductPrice product={product} />
              </TableCell>
              <TableCell>
                <StockChip product={product} />
              </TableCell>
              <TableCell className="text-muted">{product.feedName}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {products.length === 0 && <p className="p-6 text-center text-muted">No products match.</p>}
    </div>
  );
}

function ProductName({ product }: { product: ProductListItem }) {
  return (
    <span className="flex items-center gap-3">
      {product.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- retailer image URL from the feed
        <img src={product.image} alt="" loading="lazy" className="size-[42px] flex-none rounded-sm bg-surface-2 object-cover" />
      ) : (
        <span className="size-[42px] flex-none rounded-sm bg-surface-2" />
      )}
      <span className="flex flex-col">
        {product.url ? (
          <a href={product.url} target="_blank" rel="noreferrer" className="font-semibold text-ink no-underline hover:text-accent">
            {product.title}
          </a>
        ) : (
          product.title
        )}
        {product.brand && <small className="text-xs text-muted">{product.brand}</small>}
      </span>
    </span>
  );
}

function ProductPrice({ product }: { product: ProductListItem }) {
  const on_sale = product.salePrice != null && product.price != null && product.salePrice < product.price;
  if (!on_sale) return <>{format_price(product.price, product.currency)}</>;

  return (
    <>
      <b className="text-bad">{format_price(product.salePrice, product.currency)}</b> <s className="text-xs text-faint">{format_price(product.price, product.currency)}</s>
    </>
  );
}

function StockChip({ product }: { product: ProductListItem }) {
  if (!product.active) return <Chip>Removed</Chip>;
  if (product.availability && /out/i.test(product.availability)) return <Chip tone="bad">Out of stock</Chip>;
  return <Chip tone="ok">{product.availability ? "In stock" : "—"}</Chip>;
}
