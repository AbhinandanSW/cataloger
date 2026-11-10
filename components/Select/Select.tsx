"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import styles from "./Select.module.css";

export type SelectOption<V extends string> = {
  value: V;
  label: string;
  /** Second line under the label (e.g. what a role can do). */
  description?: string;
  /** Leading visual (icon, avatar, colour dot). */
  icon?: ReactNode;
  /** Indentation level for trees (folders). */
  depth?: number;
  disabled?: boolean;
};

type Props<V extends string> = {
  value: V;
  options: SelectOption<V>[];
  onChange: (value: V) => void;
  /** Visible label above the trigger. Omit and pass ariaLabel for inline use. */
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  /** Extra action at the bottom of the list (e.g. "+ New workspace"). */
  footer?: { label: string; onSelect: () => void };
  /** Custom content inside the trigger instead of the selected label. */
  renderTrigger?: (selected: SelectOption<V> | undefined) => ReactNode;
  /** Trigger text while no option matches value. */
  placeholder?: string;
  className?: string;
};

/**
 * Accessible custom dropdown (listbox pattern) replacing native <select>.
 * Keyboard: ↑ ↓ move, Enter/Space choose, Esc close, Home/End, type a letter to jump.
 * The list is position:fixed so it is never clipped by dialogs or scroll areas.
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
}: Props<V>) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];
  const itemCount = options.length + (footer ? 1 : 0);

  const openList = () => {
    if (disabled) return;
    setActive(Math.max(0, selectedIndex));
    setOpen(true);
  };

  const close = (focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  };

  const choose = (i: number) => {
    if (footer && i === options.length) {
      close(false);
      footer.onSelect();
      return;
    }
    const o = options[i];
    if (!o || o.disabled) return;
    onChange(o.value);
    close();
  };

  // Place the list under (or above, if no room) the trigger.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const place = () => {
      const r = triggerRef.current!.getBoundingClientRect();
      const listH = Math.min(320, itemCount * 40 + 12);
      const up = r.bottom + listH + 8 > window.innerHeight && r.top > listH + 8;
      setPos({ left: r.left, top: up ? r.top - listH - 6 : r.bottom + 6, width: Math.max(r.width, 200), up });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, itemCount]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !listRef.current?.contains(t)) close(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Keep the active option in view.
  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const move = (delta: number) => {
    let i = active;
    for (let n = 0; n < itemCount; n++) {
      i = (i + delta + itemCount) % itemCount;
      if (i === options.length || !options[i]?.disabled) break;
    }
    setActive(i);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        move(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        move(-1);
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        setActive(itemCount - 1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(active);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation(); // don't close a surrounding dialog
        close();
        break;
      case "Tab":
        close(false);
        break;
      default:
        if (e.key.length === 1) {
          const k = e.key.toLowerCase();
          const i = options.findIndex((o, idx) => idx > active && o.label.toLowerCase().startsWith(k));
          const j = i >= 0 ? i : options.findIndex((o) => o.label.toLowerCase().startsWith(k));
          if (j >= 0) setActive(j);
        }
    }
  };

  return (
    <div className={[styles.wrap, className].filter(Boolean).join(" ")}>
      {label && (
        <label className={styles.label} id={`${id}-label`} htmlFor={`${id}-trigger`}>
          {label}
        </label>
      )}
      <button
        ref={triggerRef}
        id={`${id}-trigger`}
        type="button"
        className={`${styles.trigger} ${styles[size]} ${open ? styles.open : ""}`}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={label ? undefined : ariaLabel}
        aria-labelledby={label ? `${id}-label ${id}-trigger` : undefined}
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
      >
        {renderTrigger ? (
          renderTrigger(selected)
        ) : (
          <span className={styles.value}>
            {selected?.icon}
            <span className={styles.text}>{selected?.label ?? placeholder}</span>
          </span>
        )}
        <svg className={styles.chevron} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && pos && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          className={`${styles.list} ${pos.up ? styles.up : ""}`}
          style={{ left: pos.left, top: pos.top, minWidth: pos.width }}
          aria-labelledby={label ? `${id}-label` : undefined}
          aria-label={label ? undefined : ariaLabel}
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={o.value === value}
              aria-disabled={o.disabled || undefined}
              className={`${styles.option} ${i === active ? styles.active : ""} ${o.disabled ? styles.disabled : ""}`}
              style={o.depth ? { paddingLeft: 10 + o.depth * 16 } : undefined}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              {o.icon}
              <span className={styles.optText}>
                <span>{o.label}</span>
                {o.description && <small>{o.description}</small>}
              </span>
              {o.value === value && (
                <svg className={styles.check} viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </li>
          ))}
          {footer && (
            <li
              id={`${id}-opt-${options.length}`}
              data-index={options.length}
              role="option"
              aria-selected={false}
              className={`${styles.option} ${styles.footer} ${active === options.length ? styles.active : ""}`}
              onMouseEnter={() => setActive(options.length)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(options.length)}
            >
              {footer.label}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
