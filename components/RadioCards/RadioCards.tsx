"use client";

import { useId, type ReactNode } from "react";
import styles from "./RadioCards.module.css";

export type RadioCardOption<V extends string> = {
  value: V;
  label: string;
  description?: string;
  badge?: string;
  icon?: ReactNode;
};

/** A vertical list of large radio options (native radios, custom look). */
export function RadioCards<V extends string>({
  legend,
  value,
  options,
  onChange,
  disabled,
}: {
  legend: string;
  value: V;
  options: RadioCardOption<V>[];
  onChange: (value: V) => void;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={styles.group} disabled={disabled}>
      <legend className="sr-only">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className={`${styles.card} ${value === o.value ? styles.on : ""}`}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span className={styles.radio} aria-hidden="true" />
          {o.icon}
          <span className={styles.text}>
            <b>
              {o.label}
              {o.badge && <em className={styles.badge}>{o.badge}</em>}
            </b>
            {o.description && <small>{o.description}</small>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
