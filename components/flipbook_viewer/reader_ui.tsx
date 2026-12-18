import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/common/cn";
import type { ProductCard } from "@/types/api";

/**
 * Small controls in the reader's own look. They use the reader-* colours, which follow the
 * workspace's brand colour, so they stay apart from the studio's ui/ library.
 */

export function ReaderIconButton({ className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn("grid size-[30px] flex-none cursor-pointer place-items-center rounded-sm border border-reader-line bg-transparent text-[15px] text-reader-ink", className)}
      {...rest}
    />
  );
}

const CTA_CLASS = "block w-full rounded-sm border-0 bg-reader-button p-2.5 text-center text-base font-semibold text-white no-underline cursor-pointer disabled:cursor-default disabled:opacity-50";

/** The filled button: "Order", "View in shop". */
export function CtaButton({ className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn(CTA_CLASS, className)} {...rest} />;
}

export function CtaLink({ className, secondary, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { secondary?: boolean }) {
  return (
    <a
      className={cn(
        CTA_CLASS,
        secondary && "border border-reader-accent bg-transparent p-[9px] text-reader-accent",
        className,
      )}
      {...rest}
    />
  );
}

export function TextButton({ className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn("cursor-pointer border-0 bg-transparent p-1 text-sm font-semibold text-reader-accent", className)} {...rest} />;
}

/** A product image, or a grey square when there is none. */
export function ProductThumb({ src, size, className }: { src?: string | null; size: number; className?: string }) {
  const box = cn("flex-none rounded-sm bg-reader-bg object-cover", className);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- shop images from the product feed
    <img src={src} alt="" loading="lazy" className={box} style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden="true" className={box} style={{ width: size, height: size }} />
  );
}

type Stock = { label: string; tone: "in" | "low" | "out" };

/** Stock from the feed's availability text. */
export function stock_of(product: ProductCard): Stock {
  const availability = (product.availability ?? "").toLowerCase();
  if (/out|sold/.test(availability)) return { label: "Out of stock", tone: "out" };
  if (/low|few|limited|preorder|backorder/.test(availability)) return { label: availability.includes("pre") ? "Pre-order" : "Low stock", tone: "low" };
  return { label: "In stock", tone: "in" };
}

const STOCK_TONES: Record<Stock["tone"], string> = {
  in: "bg-[#e7f5ec] text-[#1d7a4b]",
  low: "bg-[#fdf2df] text-[#a65d00]",
  out: "bg-[#f2f2f2] text-[#6e6e6e]",
};

export function StockBadge({ product }: { product: ProductCard }) {
  const stock = stock_of(product);
  return (
    <span className={cn("inline-flex items-center gap-[5px] self-start rounded-full px-2 py-0.5 text-[11px] font-semibold", STOCK_TONES[stock.tone])}>
      <i className="size-1.5 rounded-full bg-current" />
      {stock.label}
    </span>
  );
}

/** Price, or sale price with the old price struck through. */
export function Price({ price, sale, size = "md" }: { price: ReactNode; sale?: ReactNode; size?: "md" | "lg" | "xl" }) {
  const big = { md: "text-base", lg: "text-lg", xl: "text-2xl" }[size];
  return (
    <span className="flex flex-wrap items-baseline gap-2">
      {sale ? (
        <>
          <b className={cn(big, "text-[#b42318]")}>{sale}</b>
          <s className="text-xs text-[#8a96a2]">{price}</s>
        </>
      ) : (
        <b className={big}>{price}</b>
      )}
    </span>
  );
}

/** A labelled input in the reader's checkout. */
export function ReaderField({ label, optional, children }: { label: string; optional?: boolean; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
      <span>
        {label} {optional && <small className="font-normal text-reader-muted">optional</small>}
      </span>
      {children}
    </label>
  );
}

export const READER_INPUT_CLASS =
  "resize-y rounded-sm border border-reader-line bg-reader-panel px-2.5 py-2 font-normal text-reader-ink focus-visible:border-transparent focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-reader-accent";
