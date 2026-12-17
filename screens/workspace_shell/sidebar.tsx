"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { ApiRequestError } from "@/common/api_client";
import { BRAND } from "@/common/brand";
import { cn } from "@/common/cn";
import { hasEditRights } from "@/common/roles";
import { useFolders } from "@/hooks/queries/use_folders";
import { useMe } from "@/hooks/queries/use_me";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { AccountRow } from "./account_row";
import { FolderTree } from "./folder_tree";
import { MainNav } from "./main_nav";
import { WorkspaceAvatar } from "./workspace_avatar";
import { WorkspaceSwitcher } from "./workspace_switcher";

type SidebarProps = { collapsed: boolean; onToggle: () => void };

/** The studio sidebar: on phones a compact header instead (workspace and a scrolling row of sections). */
export function SidebarFrame({ collapsed, busy, children }: { collapsed: boolean; busy?: boolean; children?: ReactNode }) {
  return (
    <aside
      aria-label={busy ? undefined : "Studio navigation"}
      aria-busy={busy || undefined}
      className={cn(
        "theme-forest flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden border-b border-line px-3 pb-2 pt-2.5",
        "min-[761px]:gap-3.5 min-[761px]:border-b-0 min-[761px]:pb-3 min-[761px]:pt-[18px]",
        collapsed && "min-[761px]:px-2.5 min-[761px]:pt-4",
      )}
    >
      {children}
    </aside>
  );
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { workspace: ws, folderId: folder_id } = useParams<{ workspace: string; folderId?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const me = useMe();
  const workspace = useWorkspace(ws);
  const folders = useFolders(ws);
  const [creating_root, set_creating_root] = useState(false);

  const signed_out = me.error instanceof ApiRequestError && me.error.status === 401;
  useEffect(() => {
    if (signed_out) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [signed_out, pathname, router]);

  if (signed_out || me.isPending) return <SidebarFrame collapsed={collapsed} busy />;

  if (workspace.error instanceof ApiRequestError && workspace.error.status === 404) {
    // Covers the whole screen, including the page beside the sidebar.
    return (
      <div role="alert" className="fixed inset-0 z-10 grid place-items-center bg-paper">
        <div className="flex flex-col gap-2 text-center">
          <h1>Workspace not found</h1>
          <p>It does not exist, or you are not a member.</p>
          <Link href="/onboarding">Go to your workspaces</Link>
        </div>
      </div>
    );
  }

  const base = `/w/${ws}`;
  const can_edit = hasEditRights(workspace.data?.role);
  const workspace_name = workspace.data?.workspace.name ?? ws;
  const hidden_when_collapsed = collapsed && "min-[761px]:hidden";

  return (
    <SidebarFrame collapsed={collapsed}>
      <div className={cn("flex items-center gap-[9px] px-1.5 pb-0.5 text-lg font-bold tracking-[-0.02em]", collapsed && "min-[761px]:flex-col min-[761px]:gap-3 min-[761px]:p-0")}>
        <LogoMark size={28} inverted className="rounded-md" />
        <span className={cn("flex-1 whitespace-nowrap", hidden_when_collapsed)}>{BRAND.name}</span>
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? "Open sidebar" : "Close sidebar"}
          aria-expanded={!collapsed}
          title={`${collapsed ? "Open" : "Close"} sidebar (Ctrl+B)`}
          className="hidden size-7 cursor-pointer place-items-center rounded-sm border border-transparent bg-transparent text-muted hover:border-line hover:bg-surface-2 hover:text-ink min-[761px]:grid"
        >
          {collapsed ? <PanelLeftOpen size={16} strokeWidth={1.8} /> : <PanelLeftClose size={16} strokeWidth={1.8} />}
        </button>
      </div>

      {collapsed ? (
        <Link href={base} title={workspace_name} aria-label={`Workspace ${workspace_name}`} className="grid h-11 place-items-center no-underline">
          <WorkspaceAvatar name={workspace_name} size={36} />
        </Link>
      ) : (
        <WorkspaceSwitcher current={ws} name={workspace_name} role={workspace.data?.role ?? ""} workspaces={me.data?.workspaces ?? []} />
      )}

      <MainNav base={base} collapsed={collapsed} />

      {!collapsed && (
        <div className="hidden min-h-0 flex-1 flex-col min-[761px]:flex">
          <div className="flex items-center justify-between border-t border-line pl-2.5 pr-1.5 pt-3.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-faint">Folders</h2>
            {can_edit && (
              <button
                type="button"
                onClick={() => set_creating_root(true)}
                aria-label="New folder"
                title="New folder"
                className="size-6 cursor-pointer rounded-sm border border-line bg-surface text-[15px] leading-none text-muted hover:border-accent hover:bg-accent-soft hover:text-accent"
              >
                +
              </button>
            )}
          </div>

          <div className="mt-1.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-color:rgba(255,255,255,0.25)_transparent] [scrollbar-width:thin]">
            <Link
              href={base}
              className={cn("flex h-8 items-center rounded-sm pl-7 pr-2.5 no-underline", pathname === base ? "bg-accent-soft font-semibold text-accent" : "text-muted hover:bg-surface-2 hover:text-ink")}
            >
              All publications
            </Link>
            {folders.isPending ? (
              <p className="px-2.5 py-1 text-sm text-muted">Loading folders…</p>
            ) : (
              <FolderTree ws={ws} folders={folders.data ?? []} activeId={folder_id} canEdit={can_edit} creatingRoot={creating_root} onCreatingRootChange={set_creating_root} />
            )}
          </div>
        </div>
      )}

      <AccountRow name={me.data?.user.name ?? ""} email={me.data?.user.email} collapsed={collapsed} />
    </SidebarFrame>
  );
}
