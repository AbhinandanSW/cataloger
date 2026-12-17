import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/common/cn";

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: ReactNode;
  /** Second line under the label. */
  description?: ReactNode;
};

/** A checkbox with its label; the whole row is clickable. */
export function Checkbox({ label, description, className, disabled, ...rest }: CheckboxProps) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2.5 text-sm", disabled && "cursor-not-allowed opacity-60", className)}>
      <input type="checkbox" disabled={disabled} className="mt-0.5 size-4 flex-none cursor-[inherit] accent-accent" {...rest} />
      <span className="flex flex-col gap-0.5">
        <span>{label}</span>
        {description && <span className="text-xs text-muted">{description}</span>}
      </span>
    </label>
  );
}
