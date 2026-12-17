import { cn } from "@/common/cn";

type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name. Put the visible text next to the switch yourself. */
  label: string;
  disabled?: boolean;
};

/** On/off toggle. */
export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[22px] w-[38px] flex-none cursor-pointer rounded-full border-0 p-0 transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-accent" : "bg-line-strong",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-[3px] top-[3px] size-4 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)] transition-transform",
          checked && "translate-x-4",
        )}
      />
    </button>
  );
}

type SwitchFieldProps = SwitchProps & { description?: string; className?: string };

/** A switch with its label and a line of explanation, label on the left. */
export function SwitchField({ label, description, className, ...rest }: SwitchFieldProps) {
  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      <span className="flex min-w-0 flex-col gap-0.5">
        <b className="text-sm font-semibold">{label}</b>
        {description && <small className="text-xs text-muted">{description}</small>}
      </span>
      <Switch label={label} {...rest} />
    </div>
  );
}
