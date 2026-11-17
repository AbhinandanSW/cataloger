import type { ReactNode } from "react";
import { Logo } from "@/components/Logo/Logo";
import { BRAND } from "@/utils/brand";
import styles from "./AuthCard.module.css";

/**
 * Split auth layout used by sign-in, sign-up and onboarding:
 * a green brand panel on the left, the form on the right (stacks on phones).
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
      <aside className={styles.brandPanel} aria-hidden="true">
        <Logo size={36} inverted className={styles.brand} />

        <div className={styles.pitch}>
          <p className={styles.tagline}>{BRAND.tagline}</p>
          <p className={styles.lead}>Turn PDF catalogs into shoppable flipbooks your customers love to browse.</p>
        </div>

        {/* An open catalog with hotspot markers, drawn in CSS */}
        <div className={styles.book}>
          <div className={styles.bookPage}>
            <i className={styles.photoA} />
            <b />
            <b className={styles.short} />
          </div>
          <div className={styles.bookPage}>
            <i className={styles.photoB} />
            <i className={styles.photoC} />
          </div>
          <span className={styles.dot} style={{ left: "24%", top: "38%" }} />
          <span className={styles.dot} style={{ left: "68%", top: "30%" }} />
          <span className={styles.dot} style={{ left: "80%", top: "70%" }} />
          <span className={styles.productCard}>
            <i />
            <span>
              <b />
              <b className={styles.short} />
            </span>
          </span>
        </div>

        <ul className={styles.features}>
          <li>Upload a PDF, get a flipbook in minutes</li>
          <li>Product hotspots with live prices</li>
          <li>Share a link or embed on your site</li>
        </ul>
      </aside>

      <main className={styles.formSide}>
        <section className={styles.card}>
          <header className={styles.head}>
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </header>
          {children}
        </section>
        {footer && <div className={styles.footer}>{footer}</div>}
      </main>
    </div>
  );
}
