import type { ReactNode } from "react";
import { Logo } from "@/components/Logo/Logo";
import { BRAND } from "@/utils/brand";
import { IsoCatalog } from "./IsoCatalog";
import styles from "./AuthCard.module.css";

/**
 * Layout for sign-in, sign-up, password reset and onboarding: the cream page with the logo
 * and an isometric drawing on the left, the form in a large white panel on the right.
 * On phones the drawing is hidden and the panel fills the screen.
 */
export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className={styles.wrap}>
      <aside className={styles.brandSide}>
        <Logo size={34} className={styles.brand} />
        <div className={styles.art}>
          <IsoCatalog className={styles.illustration} />
          <div className={styles.pitch}>
            <p className={styles.tagline}>{BRAND.tagline}</p>
            <p className={styles.lead}>Turn PDF catalogs into shoppable flipbooks your customers love to browse.</p>
          </div>
        </div>
      </aside>

      <main className={styles.panel}>
        <div className={styles.panelInner}>
          <Logo size={30} className={styles.panelLogo} />
          <section className={styles.card}>
            <header className={styles.head}>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </header>
            {children}
          </section>
          {footer && <div className={styles.footer}>{footer}</div>}
        </div>
      </main>
    </div>
  );
}
