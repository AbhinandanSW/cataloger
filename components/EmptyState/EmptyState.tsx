import type { ReactNode } from "react";
import styles from "./EmptyState.module.css";

/** Friendly placeholder for empty lists. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.box}>
      <div className={styles.art} aria-hidden="true">
        <span />
        <span />
      </div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
