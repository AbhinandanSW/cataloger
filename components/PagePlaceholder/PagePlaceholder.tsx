import styles from "./PagePlaceholder.module.css";

type Props = {
  title: string;
  description: string;
  route: string;
  params?: Record<string, string>;
  planned?: string[];
};

/** Temporary body for pages that are scaffolded but not built yet. */
export function PagePlaceholder({ title, description, route, params, planned = [] }: Props) {
  return (
    <section className={styles.box}>
      <span className={styles.tag}>Not built yet</span>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.desc}>{description}</p>
      <dl className={styles.meta}>
        <dt>Route</dt>
        <dd>
          <code>{route}</code>
        </dd>
        {params &&
          Object.entries(params).map(([k, v]) => (
            <div key={k} className={styles.row}>
              <dt>{k}</dt>
              <dd>
                <code>{v}</code>
              </dd>
            </div>
          ))}
      </dl>
      {planned.length > 0 && (
        <ul className={styles.list}>
          {planned.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
