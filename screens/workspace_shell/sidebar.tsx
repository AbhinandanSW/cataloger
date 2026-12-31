"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { ApiRequestError } from "@/common/api_client";
import { BRAND } from "@/common/brand";
import { cn } from "@/common/cn";
import { has_edit_rights } from "@/common/roles";
import { remember_return_path } from "@/common/return_path";
import { useFolders } from "@/hooks/queries/use_folders";
import { useMe } from "@/hooks/queries/use_me";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { AccountRow } from "./account_row";
import { FolderTree } from "./folder_tree";
import { MainNav } from "./main_nav";
import { WorkspaceAvatar } from "./workspace_avatar";
import { WorkspaceSwitcher } from "./workspace_switcher";

type SidebarProps = { collapsed: boolean; onToggle: () => void };

/**
 * The studio sidebar: on phones a compact header instead (workspace and account in one row,
 * the sections in a second one that scrolls sideways). Collapsed, it is a rail of icons; the toggle sits at the bottom.
 */
export function SidebarFrame({ collapsed, busy, children }: { collapsed: boolean; busy?: boolean; children?: ReactNode }) {
  return (
    <aside
      aria-label={busy ? undefined : "Studio navigation"}
      aria-busy={busy || undefined}
      className={cn(
        "theme-sidebar grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 overflow-hidden border-b border-line px-3 py-2 min-[761px]:flex min-[761px]:flex-col min-[761px]:items-stretch min-[761px]:overflow-y-auto min-[761px]:[scrollbar-color:rgba(0,0,0,0.2)_transparent] min-[761px]:[scrollbar-width:thin]",
        "min-[761px]:gap-3.5 min-[761px]:border-r min-[761px]:border-b-0 min-[761px]:pb-3 min-[761px]:pt-[18px]",
        collapsed && "min-[761px]:items-center min-[761px]:px-2.5",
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

  // Where the editor's back arrow returns to.
  useEffect(() => remember_return_path(pathname + window.location.search), [pathname]);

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
  const can_edit = has_edit_rights(workspace.data?.role);
  const workspace_name = workspace.data?.workspace.name ?? ws;

  return (
    <SidebarFrame collapsed={collapsed}>
      <Link href={base} title={BRAND.name} className="hidden items-center gap-[9px] px-1.5 pb-0.5 min-[761px]:flex text-lg font-bold tracking-[-0.02em] text-ink no-underline">
        <LogoMark size={28} className="flex-none rounded-md" />
        <span className={cn("whitespace-nowrap", collapsed && "min-[761px]:hidden")}>{BRAND.name}</span>
      </Link>

      {collapsed ? (
        <>
          <Link href={base} title={workspace_name} aria-label={`Workspace ${workspace_name}`} className="hidden place-items-center no-underline min-[761px]:grid">
            <WorkspaceAvatar name={workspace_name} size={34} />
          </Link>
          <div className="min-[761px]:hidden">
            <WorkspaceSwitcher current={ws} name={workspace_name} role={workspace.data?.role ?? ""} workspaces={me.data?.workspaces ?? []} />
          </div>
        </>
      ) : (
        <WorkspaceSwitcher current={ws} name={workspace_name} role={workspace.data?.role ?? ""} workspaces={me.data?.workspaces ?? []} />
      )}

      <MainNav base={base} collapsed={collapsed} />

      <div className={cn("hidden flex-1 flex-col", !collapsed && "min-[761px]:flex")}>
        <div className="flex items-center justify-between border-t border-line pl-2.5 pr-1.5 pt-3.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-faint">Publications</h2>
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

        <div className="mt-1.5 flex flex-col gap-0.5">
          <Link
            href={base}
            className={cn("flex h-8 items-center rounded-sm pl-7 pr-2.5 no-underline", pathname === base ? "bg-white font-semibold text-ink shadow-sm" : "text-muted hover:bg-surface-2 hover:text-ink")}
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

      {collapsed && <div className="hidden flex-1 min-[761px]:block" />}

      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={`${collapsed ? "Expand" : "Collapse"} sidebar (Ctrl+B)`}
        className={cn(
          "hidden h-9 flex-none cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-3 text-sm font-medium text-muted hover:bg-black/5 hover:text-ink min-[761px]:flex",
          collapsed && "w-10 justify-center px-0",
        )}
      >
        {collapsed ? <PanelLeftOpen size={18} strokeWidth={1.8} aria-hidden="true" /> : <PanelLeftClose size={18} strokeWidth={1.8} aria-hidden="true" />}
        {!collapsed && <span>Collapse</span>}
      </button>

      <AccountRow name={me.data?.user.name ?? ""} email={me.data?.user.email} collapsed={collapsed} />
    </SidebarFrame>
  );
}
