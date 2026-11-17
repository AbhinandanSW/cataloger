"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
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
import { BRAND } from "@/utils/brand";
import styles from "./layout.module.css";

/**
 * Studio shell: collapsible sidebar (workspace switcher, nav, folders, account) + page content.
 * Only the sidebar reads URL params, so only it sits behind <Suspense>; the page
 * content (children) always renders, which keeps navigation instant.
 */
export default function ShellLayout({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useLocalFlag("fb_sidebar_collapsed");
  return (
    <div className={`${styles.shell} ${collapsed ? styles.collapsed : ""}`}>
      <Suspense fallback={<aside className={styles.side} aria-busy="true" />}>
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      </Suspense>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

const NAV = [
  { href: "", label: "Publications", icon: "M4 5h7v14H4zM13 5h7v14h-7" },
  { href: "/products", label: "Products", icon: "M6 7h15l-2 9H8zM6 7 5 3H2M9 20h.01M18 20h.01" },
  { href: "/sales", label: "Sales", icon: "M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2zM9 9h6M9 13h4" },
  { href: "/analytics", label: "Analytics", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { href: "/media", label: "Media", icon: "M3 5h18v14H3zM3 15l5-5 4 4 3-3 6 6M15.5 9.5h.01" },
  { href: "/integrations", label: "Integrations", icon: "M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5" },
  { href: "/settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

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
  const logo = (name: string) => (
    <span className={styles.logo} aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );

  return (
    <aside className={styles.side} aria-label="Studio navigation">
      <div className={styles.product}>
        <LogoMark size={26} className={styles.productMark} />
        <span className={styles.productName}>{BRAND.name}</span>
        <button
          type="button"
          className={styles.collapseBtn}
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <Icon d={collapsed ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
        </button>
      </div>

      {collapsed ? (
        <Link href={base} className={styles.logoOnly} title={wsName} aria-label={`Workspace ${wsName}`}>
          {logo(wsName)}
        </Link>
      ) : (
        <Select
          className={styles.switcher}
          ariaLabel="Workspace"
          value={ws}
          options={(me.data?.workspaces ?? []).map((w) => ({ value: w.slug, label: w.name, icon: logo(w.name), description: w.role }))}
          onChange={(slug) => router.push(`/w/${slug}`)}
          footer={{ label: "+ New workspace", onSelect: () => router.push("/onboarding") }}
          renderTrigger={() => (
            <span className={styles.switcherValue}>
              {logo(wsName)}
              <span>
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
            <Icon d={item.icon} />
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
          <Icon d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />
        </button>
      </div>
    </aside>
  );
}
