"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";
import { cn } from "@/common/cn";
import { useLogout } from "@/hooks/queries/use_auth";

/** The signed-in user at the bottom of the sidebar, with sign out. */
export function AccountRow({ name, email, collapsed }: { name: string; email?: string; collapsed: boolean }) {
  const logout = useLogout();
  const hidden_when_collapsed = collapsed && "min-[761px]:hidden";

  return (
    <div className={cn("flex items-center gap-2.5 border-t border-line px-1 pt-1.5 min-[761px]:pt-3", collapsed && "min-[761px]:mt-auto min-[761px]:justify-center min-[761px]:px-0")}>
      <span aria-hidden="true" title={collapsed ? name : undefined} className="grid size-8 flex-none place-items-center rounded-full bg-accent-soft font-bold text-accent">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <Link href="/account" title="Your account" className={cn("group flex min-w-0 flex-1 flex-col rounded-sm text-sm leading-[1.3] text-inherit no-underline", hidden_when_collapsed)}>
        <b className="truncate group-hover:text-accent">{name}</b>
        <span className="truncate text-xs text-muted">{email}</span>
      </Link>
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        aria-label="Sign out"
        title="Sign out"
        className={cn("grid size-[30px] flex-none cursor-pointer place-items-center rounded-sm border border-line bg-surface text-muted hover:border-bad hover:text-bad", hidden_when_collapsed)}
      >
        <LogOut size={16} strokeWidth={1.8} />
      </button>
    </div>
  );
}
