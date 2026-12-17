import { cn } from "@/common/cn";
import { PAGE_EFFECT_LABELS, PAGE_NUMBER_LABELS, SIDEBAR_LABELS, type PageEffect, type PageNumberStyle } from "@/types/settings";
import { SidebarIcon, type SidebarItem } from "./sidebar_items";

type PreviewProps = {
  accent: string;
  items: SidebarItem[];
  defaultView: "double" | "single";
  pageEffect: PageEffect;
  pageNumbers: PageNumberStyle;
};

const PAGE_CLASS = "relative h-[100px] w-[72px] bg-white shadow-[0_6px_16px_rgba(15,36,26,0.15)]";

/** A small drawing of the reader that follows the form as it changes. */
export function ReaderPreview({ accent, items, defaultView, pageEffect, pageNumbers }: PreviewProps) {
  const shown = items.filter((item) => item.enabled);
  const spread = defaultView === "double" ? "4–5" : "4";

  const dot = (left: string, top: string) => (
    <i
      className="absolute -ml-[5px] -mt-[5px] size-2.5 rounded-full bg-(--pv-accent) shadow-[0_0_0_3px_rgba(255,255,255,0.9)]"
      style={{ left, top }}
    />
  );

  return (
    <div
      aria-label="Preview"
      style={{ ["--pv-accent" as string]: accent }}
      className="sticky top-4 overflow-hidden rounded-lg border border-line bg-[#f3f6f4] shadow-md @max-[760px]:static @max-[760px]:-order-1 @max-[760px]:max-w-[420px]"
    >
      <div className="flex items-center gap-2 border-b border-line bg-white px-2.5 py-2">
        <span className="size-4 rounded-[4px] bg-(--pv-accent)" />
        <span className="h-1.5 max-w-[90px] flex-1 rounded-[3px] bg-line-strong" />
        {pageNumbers === "top" && <span className="ml-auto text-[9.5px] text-muted">Page 4–5 of 24</span>}
        <span className={cn("rounded-[4px] bg-(--pv-accent) px-1.5 py-0.5 text-[9.5px] font-semibold text-white", pageNumbers !== "top" && "ml-auto")}>
          {defaultView === "double" ? "2 pages" : "1 page"}
        </span>
      </div>

      <div className="flex h-[300px]">
        <div className="flex w-[58px] flex-col items-center gap-1 overflow-hidden border-r border-line bg-white px-1 py-2">
          {shown.length === 0 && <small className="text-center text-[9px] text-faint">No sidebar</small>}
          {shown.map((item, index) => (
            <span
              key={item.key}
              className={cn(
                "flex w-[50px] flex-col items-center gap-0.5 rounded-[5px] px-0.5 py-[5px] text-[8.5px] text-muted",
                index === 0 && "bg-[color-mix(in_srgb,var(--pv-accent)_12%,transparent)] font-semibold text-(--pv-accent)",
              )}
            >
              <SidebarIcon item={item.key} className="size-3.5" />
              {SIDEBAR_LABELS[item.key].label}
            </span>
          ))}
        </div>

        <div className="relative flex flex-1 items-center justify-center p-3.5">
          <span className={PAGE_CLASS}>
            {dot("40%", "45%")}
            {pageNumbers === "onPage" && <small className="absolute inset-x-0 -bottom-3.5 text-center text-[8.5px] text-muted">4</small>}
          </span>
          {defaultView === "double" && (
            <span className={cn(PAGE_CLASS, "shadow-[inset_6px_0_8px_-6px_rgba(15,36,26,0.3),0_6px_16px_rgba(15,36,26,0.15)]")}>
              {dot("60%", "35%")}
              {pageNumbers === "onPage" && <small className="absolute inset-x-0 -bottom-3.5 text-center text-[8.5px] text-muted">5</small>}
            </span>
          )}
          {pageNumbers === "counter" && (
            <span className="absolute bottom-2.5 right-2.5 rounded-full bg-[rgba(17,24,39,0.75)] px-[7px] py-0.5 text-[9px] tabular-nums text-white">{spread} / 24</span>
          )}
        </div>
      </div>

      {pageNumbers === "bar" && (
        <div className="flex items-center gap-2 border-t border-line bg-white px-2.5 py-1.5 text-[9px] text-muted">
          <span>{spread}</span>
          <i className="h-[3px] flex-1 rounded-[2px] bg-[linear-gradient(to_right,var(--pv-accent)_18%,var(--color-line-strong)_18%)]" />
          <span>24</span>
        </div>
      )}
      <p className="border-t border-line bg-white px-2.5 py-1.5 text-[10.5px] text-muted">
        {PAGE_EFFECT_LABELS[pageEffect].label} · {PAGE_NUMBER_LABELS[pageNumbers].label}
      </p>
    </div>
  );
}
