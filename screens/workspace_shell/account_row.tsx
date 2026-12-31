"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";
import { cn } from "@/common/cn";
import { useLogout } from "@/hooks/queries/use_auth";

/** The signed-in user at the bottom of the sidebar (top right on phones), with sign out. */
export function AccountRow({ name, email, collapsed }: { name: string; email?: string; collapsed: boolean }) {
  const hidden_when_collapsed = collapsed && "min-[761px]:hidden";
  const logout = useLogout();

  return (
    <div className={cn("flex items-center gap-2 min-[761px]:gap-2.5 min-[761px]:border-t min-[761px]:border-line min-[761px]:px-1 min-[761px]:pt-3", collapsed && "min-[761px]:justify-center min-[761px]:self-stretch min-[761px]:px-0")}>
      <Link href="/account" title={`${name} · your account`} aria-label="Your account" className="grid size-8 flex-none place-items-center rounded-full bg-ink font-bold text-white no-underline">
        {name.slice(0, 1).toUpperCase()}
      </Link>
      <Link href="/account" title="Your account" className={cn("group hidden min-w-0 flex-1 flex-col min-[761px]:flex rounded-sm text-sm leading-[1.3] text-inherit no-underline", hidden_when_collapsed)}>
        <b className="truncate group-hover:underline">{name}</b>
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
