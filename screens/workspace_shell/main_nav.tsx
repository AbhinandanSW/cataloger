"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, ChartColumn, Image as ImageIcon, Plug, Receipt, Settings, Tag, type LucideIcon } from "lucide-react";
import { cn } from "@/common/cn";

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "", label: "Publications", icon: BookOpen },
  { href: "/products", label: "Products", icon: Tag },
  { href: "/sales", label: "Sales", icon: Receipt },
  { href: "/analytics", label: "Analytics", icon: ChartColumn },
  { href: "/media", label: "Media", icon: ImageIcon },
  { href: "/integrations", label: "Integrations", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
];

/** The studio's sections. A row that scrolls sideways on phones; icons only when collapsed. */
export function MainNav({ base, collapsed }: { base: string; collapsed: boolean }) {
  const pathname = usePathname();

  const is_active = (href: string) => {
    // Folders and publication pages belong to Publications.
    if (href === "") return pathname === base || pathname.startsWith(`${base}/folders`) || pathname.startsWith(`${base}/p/`);
    const full = base + href;
    return pathname === full || pathname.startsWith(`${full}/`);
  };

  return (
    <nav aria-label="Main" className="-mx-1 flex flex-row gap-0.5 overflow-x-auto [scrollbar-width:none] min-[761px]:mx-0 min-[761px]:flex-col">
      {NAV.map((item) => {
        const active = is_active(item.href);
        return (
          <Link
            key={item.label}
            href={base + item.href}
            aria-current={active ? "page" : undefined}
            title={collapsed ? item.label : undefined}
            className={cn(
              "flex h-8 flex-none items-center gap-2.5 rounded-md px-2.5 no-underline min-[761px]:h-10 min-[761px]:px-3",
              active ? "bg-white font-semibold text-[#133a32]" : "font-medium text-muted hover:bg-white/8 hover:text-ink",
              collapsed && "min-[761px]:justify-center min-[761px]:px-0",
            )}
          >
            <item.icon size={18} strokeWidth={1.8} aria-hidden="true" className="flex-none" />
            <span className={cn(collapsed && "min-[761px]:hidden")}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
