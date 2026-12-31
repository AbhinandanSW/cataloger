"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, ChartColumn, Image as ImageIcon, Plug, Receipt, Settings, Tag, type LucideIcon } from "lucide-react";
import { cn } from "@/common/cn";

/** Publications is in the sidebar's Publications group when it is open; phones and the icon rail have no such group. */
const NAV: { href: string; label: string; icon: LucideIcon; phoneOnly?: boolean }[] = [
  { href: "", label: "Publications", icon: BookOpen, phoneOnly: true },
  { href: "/products", label: "Products", icon: Tag },
  { href: "/sales", label: "Sales", icon: Receipt },
  { href: "/analytics", label: "Analytics", icon: ChartColumn },
  { href: "/media", label: "Media", icon: ImageIcon },
  { href: "/integrations", label: "Integrations", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
];

/** The studio's sections. A row that scrolls sideways on phones. */
export function MainNav({ base, collapsed }: { base: string; collapsed: boolean }) {
  const pathname = usePathname();

  const is_active = (href: string) => {
    // Folders and publication pages belong to Publications.
    if (href === "") return pathname === base || pathname.startsWith(`${base}/folders`) || pathname.startsWith(`${base}/p/`);
    const full = base + href;
    return pathname === full || pathname.startsWith(`${full}/`);
  };

  return (
    <nav aria-label="Main" className="order-1 col-span-2 -mx-1 flex min-w-0 flex-row min-[761px]:order-none gap-0.5 overflow-x-auto [scrollbar-width:none] min-[761px]:mx-0 min-[761px]:flex-col">
      {NAV.map((item) => {
        const active = is_active(item.href);
        return (
          <Link
            key={item.label}
            href={base + item.href}
            title={collapsed ? item.label : undefined}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 flex-none items-center gap-2.5 rounded-md px-2.5 no-underline min-[761px]:h-10 min-[761px]:px-3",
              active ? "bg-white font-semibold text-ink shadow-sm [&>svg]:text-orange" : "font-medium text-muted hover:bg-black/5 hover:text-ink",
              item.phoneOnly && !collapsed && "min-[761px]:hidden",
              collapsed && "min-[761px]:w-10 min-[761px]:justify-center min-[761px]:px-0",
            )}
          >
            <item.icon size={18} strokeWidth={1.8} aria-hidden="true" className="flex-none" />
            <span className={cn(collapsed && "min-[761px]:sr-only")}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
