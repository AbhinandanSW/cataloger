"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/common/cn";
import { Check, ChevronDown } from "lucide-react";

export type SelectOption<V extends string> = {
  value: V;
  label: string;
  /** Second line under the label (e.g. what a role can do). */
  description?: string;
  /** Leading visual: icon, avatar, colour dot. */
  icon?: ReactNode;
  /** Indentation level, for trees such as folders. */
  depth?: number;
  disabled?: boolean;
};

type SelectProps<V extends string> = {
  value: V;
  options: SelectOption<V>[];
  onChange: (value: V) => void;
  /** Visible label above the trigger. Omit it and pass ariaLabel for inline use. */
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  /** Extra action at the bottom of the list, e.g. "+ New workspace". */
  footer?: { label: string; onSelect: () => void };
  /** Custom trigger content instead of the selected label. */
  renderTrigger?: (selected: SelectOption<V> | undefined) => ReactNode;
  placeholder?: string;
  className?: string;
  /** Extra classes for the trigger button, e.g. a taller one with a custom trigger. */
  triggerClassName?: string;
};

type Position = { left: number; top: number; width: number; up: boolean };

const LIST_MAX_HEIGHT = 320;
const OPTION_HEIGHT = 40;

/**
 * Dropdown following the listbox pattern, in place of the native <select>.
 * Keys: ↑ ↓ move, Enter or Space choose, Esc close, Home/End, a letter jumps to it.
 * The list is position: fixed, so dialogs and scroll areas never clip it.
 */
export function Select<V extends string>({
  value,
  options,
  onChange,
  label,
  ariaLabel,
  disabled,
  size = "md",
  footer,
  renderTrigger,
  placeholder = "Choose…",
  className,
  triggerClassName,
}: SelectProps<V>) {
  const id = useId();
  const trigger_ref = useRef<HTMLButtonElement>(null);
  const list_ref = useRef<HTMLUListElement>(null);
  const [open, set_open] = useState(false);
  const [active, set_active] = useState(0);
  const [position, set_position] = useState<Position | null>(null);

  const selected_index = options.findIndex((option) => option.value === value);
  const selected = options[selected_index];
  const footer_index = options.length;
  const item_count = options.length + (footer ? 1 : 0);

  const open_list = () => {
    if (disabled) return;
    set_active(Math.max(0, selected_index));
    set_open(true);
  };

  const close_list = (focus_trigger = true) => {
    set_open(false);
    if (focus_trigger) trigger_ref.current?.focus();
  };

  const choose = (index: number) => {
    if (footer && index === footer_index) {
      close_list(false);
      footer.onSelect();
      return;
    }
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    close_list();
  };

  // Under the trigger, or above it when there is no room below.
  useLayoutEffect(() => {
    if (!open || !trigger_ref.current) return;

    const place = () => {
      const rect = trigger_ref.current!.getBoundingClientRect();
      const list_height = Math.min(LIST_MAX_HEIGHT, item_count * OPTION_HEIGHT + 12);
      const up = rect.bottom + list_height + 8 > window.innerHeight && rect.top > list_height + 8;
      set_position({ left: rect.left, top: up ? rect.top - list_height - 6 : rect.bottom + 6, width: Math.max(rect.width, 200), up });
    };

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, item_count]);

  // A click anywhere else closes the list.
  useEffect(() => {
    if (!open) return;

    const on_mouse_down = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!trigger_ref.current?.contains(target) && !list_ref.current?.contains(target)) close_list(false);
    };
    document.addEventListener("mousedown", on_mouse_down);
    return () => document.removeEventListener("mousedown", on_mouse_down);
  }, [open]);

  // Keep the active option in view.
  useEffect(() => {
    if (open) list_ref.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const move = (step: number) => {
    let index = active;
    for (let tries = 0; tries < item_count; tries++) {
      index = (index + step + item_count) % item_count;
      if (index === footer_index || !options[index]?.disabled) break;
    }
    set_active(index);
  };

  const jump_to_letter = (letter: string) => {
    const starts = (option: SelectOption<V>) => option.label.toLowerCase().startsWith(letter);
    const after = options.findIndex((option, index) => index > active && starts(option));
    const first = after >= 0 ? after : options.findIndex(starts);
    if (first >= 0) set_active(first);
  };

  const handle_key_down = (event: KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        open_list();
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        move(-1);
        break;
      case "Home":
        event.preventDefault();
        set_active(0);
        break;
      case "End":
        event.preventDefault();
        set_active(item_count - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(active);
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation(); // keep a surrounding dialog open
        close_list();
        break;
      case "Tab":
        close_list(false);
        break;
      default:
        if (event.key.length === 1) jump_to_letter(event.key.toLowerCase());
    }
  };

  const option_class = (index: number, is_disabled?: boolean) =>
    cn(
      "flex min-h-9 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-[13.5px] aria-selected:font-semibold aria-selected:text-accent",
      index === active && "bg-accent-soft",
      is_disabled && "cursor-not-allowed text-faint",
    );

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {label && (
        <label id={`${id}-label`} htmlFor={`${id}-trigger`} className="text-sm font-semibold">
          {label}
        </label>
      )}

      <button
        ref={trigger_ref}
        id={`${id}-trigger`}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={label ? undefined : ariaLabel}
        aria-labelledby={label ? `${id}-label ${id}-trigger` : undefined}
        aria-activedescendant={open ? `${id}-option-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? close_list() : open_list())}
        onKeyDown={handle_key_down}
        className={cn(
          "group flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-line-strong bg-surface text-left text-ink transition-[border-color,box-shadow]",
          "hover:enabled:border-faint focus-visible:border-accent focus-visible:shadow-focus focus-visible:outline-none",
          "disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted",
          size === "md" ? "h-[38px] pl-3 pr-2.5 text-[13.5px]" : "h-[30px] pl-2.5 pr-2 text-[12.5px]",
          open && "border-accent shadow-focus",
          triggerClassName,
        )}
      >
        {renderTrigger ? (
          renderTrigger(selected)
        ) : (
          <span className="flex min-w-0 items-center gap-2">
            {selected?.icon}
            <span className="truncate">{selected?.label ?? placeholder}</span>
          </span>
        )}
        <ChevronDown className={cn("size-4 flex-none text-muted transition-transform", open && "rotate-180")} />
      </button>

      {open && position && (
        <ul
          ref={list_ref}
          id={`${id}-list`}
          role="listbox"
          aria-labelledby={label ? `${id}-label` : undefined}
          aria-label={label ? undefined : ariaLabel}
          style={{ left: position.left, top: position.top, minWidth: position.width }}
          className={cn(
            "fixed z-[1000] m-0 max-h-80 max-w-[min(360px,calc(100vw-24px))] list-none overflow-y-auto rounded-lg border border-line bg-surface p-1.5 text-ink shadow-lg",
            position.up ? "animate-pop-up" : "animate-pop",
          )}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-option-${index}`}
              data-index={index}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              className={option_class(index, option.disabled)}
              style={option.depth ? { paddingLeft: 10 + option.depth * 16 } : undefined}
              onMouseEnter={() => set_active(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              {option.icon}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{option.label}</span>
                {option.description && <small className="text-xs font-normal text-muted">{option.description}</small>}
              </span>
              {option.value === value && <Check className="size-4 flex-none text-accent" />}
            </li>
          ))}

          {footer && (
            <li
              id={`${id}-option-${footer_index}`}
              data-index={footer_index}
              role="option"
              aria-selected={false}
              className={cn(option_class(footer_index), "mt-1 rounded-t-none border-t border-line font-semibold text-accent")}
              onMouseEnter={() => set_active(footer_index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(footer_index)}
            >
              {footer.label}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
