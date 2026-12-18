import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/common/cn";

type Variant = "primary" | "secondary" | "danger" | "ghost" | "link";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "border-accent bg-accent text-accent-ink shadow-none not-disabled:hover:border-accent-hover not-disabled:hover:bg-accent-hover",
  secondary: "border-line-strong bg-surface text-ink not-disabled:hover:border-accent not-disabled:hover:text-accent",
  danger: "border-line-strong bg-surface text-bad not-disabled:hover:border-bad not-disabled:hover:bg-bad-soft",
  ghost: "border-transparent bg-transparent shadow-none not-disabled:hover:bg-idle-soft",
  /** Looks like a link; for actions that are not the main one, e.g. "Use a recovery code". */
  link: "h-auto! border-0 bg-transparent p-0! text-accent shadow-none not-disabled:hover:underline",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-[18px] text-[13.5px]",
  lg: "h-11 px-5 text-base",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

/** Every button-shaped control: style comes from `variant` and `size`. */
export function button_class({ variant = "secondary", size = "md" }: { variant?: Variant; size?: Size } = {}) {
  return cn(
    "inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium leading-none no-underline shadow-sm transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none",
    VARIANTS[variant],
    SIZES[size],
  );
}

export function Button({ variant, size, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={cn(button_class({ variant, size }), className)} {...rest} />;
}

/** Square button holding only an icon; `label` is read out by screen readers. */
export function IconButton({
  label,
  size = "md",
  className,
  type = "button",
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & { label: string; size?: Size }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted transition-colors",
        "hover:enabled:bg-surface-2 hover:enabled:text-ink disabled:cursor-not-allowed disabled:opacity-40",
        size === "sm" ? "size-7" : "size-8",
        className,
      )}
      {...rest}
    />
  );
}
