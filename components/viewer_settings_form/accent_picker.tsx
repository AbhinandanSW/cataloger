import { cn } from "@/common/cn";

const SWATCHES = ["#f26b1d", "#0b0b0b", "#15803d", "#0f766e", "#1d4ed8", "#7c3aed", "#be123c", "#811459"];

export const is_hex_colour = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

type AccentPickerProps = { value: string; disabled: boolean; onChange: (value: string) => void };

/** Brand colour: a row of suggested swatches and a hex input. */
export function AccentPicker({ value, disabled, onChange }: AccentPickerProps) {
  const valid = is_hex_colour(value);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {SWATCHES.map((swatch) => {
          const on = value.toLowerCase() === swatch;
          return (
            <button
              key={swatch}
              type="button"
              aria-label={`Use ${swatch}`}
              aria-pressed={on}
              disabled={disabled}
              onClick={() => onChange(swatch)}
              style={{ background: swatch }}
              className={cn(
                "size-7 cursor-pointer rounded-full border-2 border-surface disabled:cursor-not-allowed",
                on ? "shadow-[0_0_0_2px_var(--color-ink)]" : "shadow-[0_0_0_1px_var(--color-line-strong)]",
              )}
            />
          );
        })}

        <label className="ml-1.5 flex h-[34px] items-center gap-2 rounded-md border border-line-strong px-2.5 focus-within:border-accent focus-within:shadow-focus">
          <span className="size-3.5 rounded-full border border-line-strong" style={{ background: valid ? value : "transparent" }} />
          <input
            value={value}
            maxLength={7}
            aria-label="Hex colour"
            aria-invalid={!valid}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            className="w-[76px] border-0 bg-transparent font-mono text-sm text-ink focus:outline-none"
          />
        </label>
      </div>
      {!valid && <small className="text-[12.5px] text-bad">Use a hex colour like #15803d</small>}
    </div>
  );
}
