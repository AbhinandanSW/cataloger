import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./PageHeader.module.css";

type Tab = { href: string; label: string; active: boolean };

/** Studio page header: breadcrumb, title, description, actions on the right, optional tabs underneath. */
export function PageHeader({
  crumbs,
  title,
  description,
  actions,
  tabs,
}: {
  crumbs?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  tabs?: Tab[];
}) {
  return (
    <header className={styles.header}>
      <div className={styles.row}>
        <div className={styles.text}>
          {crumbs && <div className={styles.crumbs}>{crumbs}</div>}
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {tabs && (
        <nav className={styles.tabs} aria-label="Sections">
          {tabs.map((t) => (
            <Link key={t.href} href={t.href} className={t.active ? styles.tabOn : styles.tab} aria-current={t.active ? "page" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
