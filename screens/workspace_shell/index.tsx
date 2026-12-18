"use client";

import { Suspense, useEffect, type ReactNode } from "react";
import { cn } from "@/common/cn";
import { useLocalFlag } from "@/hooks/use_local_flag";
import { Sidebar, SidebarFrame } from "./sidebar";

/**
 * The studio around every workspace page: a sidebar that collapses to icons, and the page. Only the sidebar reads
 * the address, so only it waits behind <Suspense>; the page always renders, which keeps
 * navigation instant.
 */
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const [collapsed, set_collapsed] = useLocalFlag("fb_sidebar_collapsed");

  // Ctrl/⌘ + B or Ctrl/⌘ + \ opens and closes the sidebar.
  useEffect(() => {
    const on_key = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || (event.key !== "b" && event.key !== "\\")) return;
      if ((event.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
      event.preventDefault();
      set_collapsed(!collapsed);
    };
    window.addEventListener("keydown", on_key);
    return () => window.removeEventListener("keydown", on_key);
  }, [collapsed, set_collapsed]);

  return (
    <div
      className={cn(
        "grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] bg-white transition-[grid-template-columns] duration-200",
        "min-[761px]:grid-rows-none",
        collapsed ? "min-[761px]:grid-cols-[64px_1fr]" : "min-[761px]:grid-cols-[256px_1fr]",
      )}
    >
      <Suspense fallback={<SidebarFrame collapsed={collapsed} busy />}>
        <Sidebar collapsed={collapsed} onToggle={() => set_collapsed(!collapsed)} />
      </Suspense>
      <main className="min-h-0 min-w-0 overflow-y-auto bg-white [--color-paper:#ffffff]">{children}</main>
    </div>
  );
}
