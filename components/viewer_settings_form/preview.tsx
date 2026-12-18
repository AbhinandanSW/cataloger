import { cn } from "@/common/cn";
import { PAGE_EFFECT_LABELS, PAGE_NUMBER_LABELS, SIDEBAR_LABELS, TOOLBAR_POSITION_LABELS, TOOLBAR_STYLE_LABELS, type PageEffect, type PageNumberStyle, type ToolbarSettings } from "@/types/settings";
import { SidebarIcon, type SidebarItem } from "./sidebar_items";

type PreviewProps = {
  accent: string;
  items: SidebarItem[];
  toolbar: ToolbarSettings;
  defaultView: "double" | "single";
  pageEffect: PageEffect;
  pageNumbers: PageNumberStyle;
};

const PAGE_CLASS = "relative h-[100px] w-[72px] bg-white shadow-[0_6px_16px_rgba(0,0,0,0.15)]";

const FLOAT_PLACE = { left: "left-2 top-2", right: "right-2 top-2", top: "inset-x-0 top-2 mx-auto w-fit", bottom: "inset-x-0 bottom-2 mx-auto w-fit" };
const MENU_PLACE = { left: "left-2 top-2", right: "right-2 top-2", top: "left-1/2 top-2 -translate-x-1/2", bottom: "bottom-2 left-1/2 -translate-x-1/2" };

/** A small drawing of the reader that follows the form as it changes. */
export function ReaderPreview({ accent, items, toolbar, defaultView, pageEffect, pageNumbers }: PreviewProps) {
  const shown = items.filter((item) => item.enabled);
  const spread = defaultView === "double" ? "4–5" : "4";

  const dot = (left: string, top: string) => (
    <i
      className="absolute -ml-[5px] -mt-[5px] size-2.5 rounded-full bg-(--pv-accent) shadow-[0_0_0_3px_rgba(255,255,255,0.9)]"
      style={{ left, top }}
    />
  );

  const horizontal = toolbar.position === "top" || toolbar.position === "bottom";
  const floating = toolbar.style === "floating";
  const show_bar = shown.length > 0 && (toolbar.visibility === "always" || toolbar.visibility === "hidable");
  const bar = (
    <div
      className={cn(
        "z-1 flex gap-1 overflow-hidden bg-white",
        horizontal ? "flex-row items-center justify-center px-1.5 py-1" : "flex-col items-center px-1 py-2",
        floating
          ? cn("absolute rounded-xl border border-line shadow-md", FLOAT_PLACE[toolbar.position], horizontal ? "max-w-[calc(100%-16px)]" : "max-h-[calc(100%-16px)]")
          : cn("flex-none border-line", { left: "border-r", right: "border-l", top: "border-b", bottom: "border-t" }[toolbar.position], !horizontal && (toolbar.labels ? "w-[58px]" : "w-9")),
      )}
    >
      {shown.map((item, index) => (
        <span
          key={item.key}
          title={SIDEBAR_LABELS[item.key].label}
          className={cn(
            "flex flex-none items-center gap-0.5 rounded-[5px] px-0.5 py-[5px] text-[8.5px] text-muted",
            horizontal ? "flex-row px-1" : "flex-col",
            !horizontal && toolbar.labels && "w-[50px]",
            index === 0 && "bg-[color-mix(in_srgb,var(--pv-accent)_12%,transparent)] font-semibold text-(--pv-accent)",
          )}
        >
          <SidebarIcon item={item.key} className="size-3.5" />
          {toolbar.labels && !(horizontal && shown.length > 5) && SIDEBAR_LABELS[item.key].label}
        </span>
      ))}
    </div>
  );

  return (
    <div
      aria-label="Preview"
      style={{ ["--pv-accent" as string]: accent }}
      className="sticky top-4 overflow-hidden rounded-lg border border-line bg-[#f4f4f4] shadow-md @max-[760px]:static @max-[760px]:-order-1 @max-[760px]:max-w-[420px]"
    >
      <div className="flex items-center gap-2 border-b border-line bg-white px-2.5 py-2">
        <span className="size-4 rounded-[4px] bg-(--pv-accent)" />
        <span className="h-1.5 max-w-[90px] flex-1 rounded-[3px] bg-line-strong" />
        {pageNumbers === "top" && <span className="ml-auto text-[9.5px] text-muted">Page 4–5 of 24</span>}
        <span className={cn("rounded-[4px] bg-(--pv-accent) px-1.5 py-0.5 text-[9.5px] font-semibold text-white", pageNumbers !== "top" && "ml-auto")}>
          {defaultView === "double" ? "2 pages" : "1 page"}
        </span>
      </div>

      <div className={cn("relative flex h-[300px]", { left: "flex-row", right: "flex-row-reverse", top: "flex-col", bottom: "flex-col-reverse" }[toolbar.position])}>
        {show_bar && !floating && bar}

        <div className="relative flex min-h-0 flex-1 items-center justify-center p-3.5">
          <span className={PAGE_CLASS}>
            {dot("40%", "45%")}
            {pageNumbers === "onPage" && <small className="absolute inset-x-0 -bottom-3.5 text-center text-[8.5px] text-muted">4</small>}
          </span>
          {defaultView === "double" && (
            <span className={cn(PAGE_CLASS, "shadow-[inset_6px_0_8px_-6px_rgba(0,0,0,0.3),0_6px_16px_rgba(0,0,0,0.15)]")}>
              {dot("60%", "35%")}
              {pageNumbers === "onPage" && <small className="absolute inset-x-0 -bottom-3.5 text-center text-[8.5px] text-muted">5</small>}
            </span>
          )}
          {pageNumbers === "counter" && (
            <span className="absolute bottom-2.5 right-2.5 rounded-full bg-[rgba(17,24,39,0.75)] px-[7px] py-0.5 text-[9px] tabular-nums text-white">{spread} / 24</span>
          )}
          {show_bar && floating && bar}
          {toolbar.visibility === "startHidden" && shown.length > 0 && (
            <span className={cn("absolute grid size-6 place-items-center rounded-full border border-line bg-white text-[11px] shadow-sm", MENU_PLACE[toolbar.position])}>≡</span>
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
        Toolbar: {TOOLBAR_POSITION_LABELS[toolbar.position].toLowerCase()}, {TOOLBAR_STYLE_LABELS[toolbar.style].label.toLowerCase()} · {PAGE_EFFECT_LABELS[pageEffect].label} ·{" "}
        {PAGE_NUMBER_LABELS[pageNumbers].label}
      </p>
    </div>
  );
}
