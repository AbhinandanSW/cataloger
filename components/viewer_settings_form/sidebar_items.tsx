"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { RAIL_ICONS } from "@/components/flipbook_viewer/rail_icons";
import { cn } from "@/common/cn";
import { SIDEBAR_LABELS, type SidebarItemKey } from "@/types/settings";
import { Switch } from "@/ui";

export type SidebarItem = { key: SidebarItemKey; enabled: boolean };

export function SidebarIcon({ item, className }: { item: SidebarItemKey; className?: string }) {
  const Icon = RAIL_ICONS[item];
  return <Icon strokeWidth={1.8} aria-hidden="true" className={className} />;
}

type SidebarItemsProps = {
  items: SidebarItem[];
  disabled: boolean;
  onChange: (items: SidebarItem[]) => void;
};

const ORDER_BUTTON_CLASS =
  "grid size-[26px] cursor-pointer place-items-center rounded-sm border border-line bg-surface p-0 text-muted hover:enabled:border-accent hover:enabled:text-accent disabled:cursor-default disabled:opacity-35";

/** The reader's sidebar items: switch each on or off and move it up or down. */
export function SidebarItems({ items, disabled, onChange }: SidebarItemsProps) {
  const move = (index: number, step: -1 | 1) => {
    const next = [...items];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onChange(next);
  };

  const set_enabled = (key: SidebarItemKey, enabled: boolean) => onChange(items.map((item) => (item.key === key ? { ...item, enabled } : item)));

  return (
    <ol className="m-0 mt-1 list-none divide-y divide-line overflow-hidden rounded-lg border border-line p-0">
      {items.map((item, index) => {
        const { label, help } = SIDEBAR_LABELS[item.key];
        return (
          <li key={item.key} className="flex items-center gap-3 bg-surface px-3 py-2.5">
            <SidebarIcon item={item.key} className={cn("size-5 flex-none text-accent", !item.enabled && "opacity-50")} />
            <span className={cn("flex min-w-0 flex-1 flex-col", !item.enabled && "opacity-50")}>
              <b className="font-semibold">{label}</b>
              <small className="text-xs text-muted">{help}</small>
            </span>
            <span className="flex gap-0.5">
              <button type="button" aria-label={`Move ${label} up`} disabled={disabled || index === 0} onClick={() => move(index, -1)} className={ORDER_BUTTON_CLASS}>
                <ChevronUp size={15} strokeWidth={2} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Move ${label} down`}
                disabled={disabled || index === items.length - 1}
                onClick={() => move(index, 1)}
                className={ORDER_BUTTON_CLASS}
              >
                <ChevronDown size={15} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
            <Switch label={`Show ${label}`} checked={item.enabled} disabled={disabled} onChange={(on) => set_enabled(item.key, on)} />
          </li>
        );
      })}
    </ol>
  );
}
