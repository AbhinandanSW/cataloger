"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  ChartColumn,
  Image as ImageIcon,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Receipt,
  Settings,
  Tag,
  type LucideIcon,
} from "lucide-react";
import { FolderTree } from "@/components/FolderTree/FolderTree";
import { Select } from "@/components/Select/Select";
import { useLogout } from "@/hooks/useAuth";
import { useFolders } from "@/hooks/useFolders";
import { useLocalFlag } from "@/hooks/useLocalFlag";
import { useMe } from "@/hooks/useMe";
import { useWorkspace } from "@/hooks/useWorkspace";
import { ApiRequestError } from "@/utils/apiClient";
import { hasEditRights } from "@/utils/roles";
import { LogoMark } from "@/components/Logo/Logo";
import { WorkspaceAvatar } from "@/components/WorkspaceAvatar/WorkspaceAvatar";
import { BRAND } from "@/utils/brand";
import styles from "./layout.module.css";

/**
 * Studio shell: collapsible sidebar (workspace switcher, nav, folders, account) + page content.
 * Only the sidebar reads URL params, so only it sits behind <Suspense>; the page
 * content (children) always renders, which keeps navigation instant.
 */
export default function ShellLayout({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useLocalFlag("fb_sidebar_collapsed");
  // Ctrl/⌘ + B or Ctrl/⌘ +  opens and closes the sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "b" || e.key === "\\")) {
        if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
        e.preventDefault();
        setCollapsed(!collapsed);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [collapsed, setCollapsed]);
  return (
    <div className={`${styles.shell} ${collapsed ? styles.collapsed : ""}`}>
      <Suspense fallback={<aside className={styles.side} aria-busy="true" />}>
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      </Suspense>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "", label: "Publications", icon: BookOpen },
  { href: "/products", label: "Products", icon: Tag },
  { href: "/sales", label: "Sales", icon: Receipt },
  { href: "/analytics", label: "Analytics", icon: ChartColumn },
  { href: "/media", label: "Media", icon: ImageIcon },
  { href: "/integrations", label: "Integrations", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
];

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { workspace: ws, folderId } = useParams<{ workspace: string; folderId?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const me = useMe();
  const workspace = useWorkspace(ws);
  const folders = useFolders(ws);
  const logout = useLogout();
  const [creatingRoot, setCreatingRoot] = useState(false);

  const signedOut = me.error instanceof ApiRequestError && me.error.status === 401;
  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, pathname, router]);

  if (signedOut || me.isPending) return <aside className={styles.side} aria-busy="true" />;

  if (workspace.error instanceof ApiRequestError && workspace.error.status === 404) {
    // Covers the whole screen, including page content rendered beside the sidebar.
    return (
      <div className={styles.overlay} role="alert">
        <div className={styles.notFound}>
          <h1>Workspace not found</h1>
          <p>It does not exist, or you are not a member.</p>
          <Link href="/onboarding">Go to your workspaces</Link>
        </div>
      </div>
    );
  }

  const base = `/w/${ws}`;
  const canEdit = hasEditRights(workspace.data?.role);
  const wsName = workspace.data?.workspace.name ?? ws;
  const userName = me.data?.user.name ?? "";
  const isActive = (href: string) => {
    const full = base + href;
    if (href === "") return pathname === base || pathname.startsWith(`${base}/folders`) || pathname.startsWith(`${base}/p/`);
    return pathname === full || pathname.startsWith(`${full}/`);
  };
  const logo = (name: string, size = 32) => <WorkspaceAvatar name={name} size={size} />;

  return (
    <aside className={styles.side} aria-label="Studio navigation">
      <div className={styles.product}>
        <LogoMark size={28} inverted className={styles.productMark} />
        <span className={styles.productName}>{BRAND.name}</span>
        <button
          type="button"
          className={styles.collapseBtn}
          onClick={onToggle}
          aria-label={collapsed ? "Open sidebar" : "Close sidebar"}
          aria-expanded={!collapsed}
          title={`${collapsed ? "Open" : "Close"} sidebar (Ctrl+B)`}
        >
          {collapsed ? <PanelLeftOpen size={18} strokeWidth={1.8} /> : <PanelLeftClose size={18} strokeWidth={1.8} />}
        </button>
      </div>

      {collapsed ? (
        <Link href={base} className={styles.logoOnly} title={wsName} aria-label={`Workspace ${wsName}`}>
          {logo(wsName, 36)}
        </Link>
      ) : (
        <Select
          className={styles.switcher}
          ariaLabel="Workspace"
          value={ws}
          options={(me.data?.workspaces ?? []).map((w) => ({ value: w.slug, label: w.name, icon: logo(w.name, 28), description: w.role }))}
          onChange={(slug) => router.push(`/w/${slug}`)}
          footer={{ label: "+ New workspace", onSelect: () => router.push("/onboarding") }}
          renderTrigger={() => (
            <span className={styles.switcherValue}>
              {logo(wsName)}
              <span className={styles.switcherText}>
                <b>{wsName}</b>
                <small>{workspace.data?.role ?? ""}</small>
              </span>
            </span>
          )}
        />
      )}

      <nav className={styles.nav} aria-label="Main">
        {NAV.map((item) => (
          <Link
            key={item.label}
            href={base + item.href}
            className={isActive(item.href) ? styles.navActive : undefined}
            aria-current={isActive(item.href) ? "page" : undefined}
            title={collapsed ? item.label : undefined}
          >
            <item.icon size={18} strokeWidth={1.8} aria-hidden="true" />
            <span className={styles.navLabel}>{item.label}</span>
          </Link>
        ))}
      </nav>

      {!collapsed && (
        <>
          <div className={styles.foldersHead}>
            <h2>Folders</h2>
            {canEdit && (
              <button type="button" onClick={() => setCreatingRoot(true)} aria-label="New folder" title="New folder">
                +
              </button>
            )}
          </div>
          <div className={styles.folders}>
            <Link href={base} className={`${styles.allLink} ${pathname === base ? styles.allActive : ""}`}>
              All publications
            </Link>
            {folders.isPending ? (
              <p className={styles.muted}>Loading folders…</p>
            ) : (
              <FolderTree
                ws={ws}
                nodes={folders.data ?? []}
                activeId={folderId}
                canEdit={canEdit}
                creatingRoot={creatingRoot}
                onCreatingRootChange={setCreatingRoot}
              />
            )}
          </div>
        </>
      )}

      <div className={styles.account}>
        <span className={styles.avatar} aria-hidden="true" title={collapsed ? userName : undefined}>
          {userName.slice(0, 1).toUpperCase()}
        </span>
        <Link href="/account" className={styles.who} title="Your account">
          <b>{userName}</b>
          <span>{me.data?.user.email}</span>
        </Link>
        <button
          type="button"
          className={styles.signOut}
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut size={16} strokeWidth={1.8} />
        </button>
      </div>
    </aside>
  );
}
