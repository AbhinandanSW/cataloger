import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import styles from "./TextField.module.css";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: ReactNode;
};

/** Labelled input with optional hint and error message. */
export function TextField({ label, error, hint, id, className, ...rest }: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const msgId = `${inputId}-msg`;
  return (
    <div className={[styles.field, className].filter(Boolean).join(" ")}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      <input
        id={inputId}
        className={`${styles.input} ${error ? styles.invalid : ""}`}
        aria-invalid={!!error}
        aria-describedby={error || hint ? msgId : undefined}
        {...rest}
      />
      {error ? (
        <span id={msgId} className={styles.error}>
          {error}
        </span>
      ) : hint ? (
        <span id={msgId} className={styles.hint}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}
