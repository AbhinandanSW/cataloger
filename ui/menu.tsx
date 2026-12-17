"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/common/cn";

const ITEM_CLASS =
  "flex h-8 w-full cursor-pointer items-center justify-between rounded-sm border-0 bg-transparent px-2.5 text-left text-sm text-ink no-underline hover:bg-accent-soft hover:text-accent disabled:cursor-default disabled:text-faint disabled:hover:bg-transparent";

type MenuProps = {
  /** Accessible name of the trigger button. */
  label: string;
  /** What the trigger shows; "⋯" by default. */
  trigger?: ReactNode;
  /** Gets `close` so an item can shut the menu when picked. */
  children: (close: () => void) => ReactNode;
};

/** A button that opens a small list of actions below it. Closes on outside click or Escape. */
export function Menu({ label, trigger = "⋯", children }: MenuProps) {
  const [open, set_open] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close_on = (event: MouseEvent | KeyboardEvent) => {
      const outside = event instanceof KeyboardEvent ? event.key === "Escape" : !wrapper.current?.contains(event.target as Node);
      if (outside) set_open(false);
    };
    document.addEventListener("mousedown", close_on);
    document.addEventListener("keydown", close_on);
    return () => {
      document.removeEventListener("mousedown", close_on);
      document.removeEventListener("keydown", close_on);
    };
  }, [open]);

  return (
    <div ref={wrapper} className="relative flex-none">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => set_open(!open)}
        className="h-7 w-[30px] cursor-pointer rounded-sm border border-transparent bg-transparent text-base leading-none text-muted hover:border-line hover:bg-surface-2 hover:text-ink aria-expanded:border-line aria-expanded:bg-surface-2 aria-expanded:text-ink"
      >
        {trigger}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-8 z-10 flex w-[210px] animate-pop flex-col rounded-lg border border-line bg-surface p-1.5 shadow-lg">
          {children(() => set_open(false))}
        </div>
      )}
    </div>
  );
}

type ItemProps = { children: ReactNode; danger?: boolean; disabled?: boolean; title?: string; checked?: boolean; onClick?: () => void };

export function MenuItem({ children, danger, disabled, title, checked, onClick }: ItemProps) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={cn(ITEM_CLASS, danger && "text-bad hover:bg-bad-soft hover:text-bad")}
    >
      {children}
      {checked && <span aria-hidden="true">✓</span>}
    </button>
  );
}

export function MenuLink({ href, children, external }: { href: string; children: ReactNode; external?: boolean }) {
  if (external) {
    return (
      <a role="menuitem" href={href} target="_blank" rel="noreferrer" className={ITEM_CLASS}>
        {children}
      </a>
    );
  }
  return (
    <Link role="menuitem" href={href} className={ITEM_CLASS}>
      {children}
    </Link>
  );
}

export function MenuSeparator() {
  return <hr className="my-1.5 border-0 border-t border-line" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <span className="px-2.5 pb-0.5 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">{children}</span>;
}
