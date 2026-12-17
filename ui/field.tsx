"use client";

import { useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { cn } from "@/common/cn";

/** The soft filled look of every text control: no border until hovered, focused or wrong. */
export const CONTROL_CLASS = cn(
  "w-full rounded-md border border-transparent bg-field px-3.5 text-ink placeholder:text-faint transition-[border-color,box-shadow]",
  "hover:enabled:border-line-strong focus:border-accent focus:bg-surface focus:shadow-focus focus:outline-none",
  "disabled:bg-surface-2 disabled:text-muted aria-invalid:border-bad",
);

type FieldProps = {
  label: ReactNode;
  /** Shown under the control; replaced by `error` when there is one. */
  hint?: ReactNode;
  error?: string;
  className?: string;
  /** Renders the control, wired to the label and message. */
  children: (control: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
};

/** Label, control and hint or error, connected for screen readers. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const message_id = `${id}-message`;
  const message = error ?? hint;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[12.5px] font-medium text-accent">
        {label}
      </label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": message ? message_id : undefined })}
      {message && (
        <span id={message_id} className={cn("text-xs", error ? "text-bad" : "text-muted")}>
          {message}
        </span>
      )}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(CONTROL_CLASS, "h-11", className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(CONTROL_CLASS, "min-h-24 resize-y py-2.5 leading-normal", className)} {...rest} />;
}

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode; error?: string };

/** A labelled single-line input. */
export function TextField({ label, hint, error, className, ...rest }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(control) => <Input {...control} {...rest} />}
    </Field>
  );
}

type TextAreaFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: ReactNode; hint?: ReactNode; error?: string };

/** A labelled multi-line input. */
export function TextAreaField({ label, hint, error, className, ...rest }: TextAreaFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(control) => <Textarea {...control} {...rest} />}
    </Field>
  );
}
