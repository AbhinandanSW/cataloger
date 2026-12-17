import type { FormEvent, ReactNode } from "react";

/** The form inside an auth card: fields stacked with even spacing. */
export function AuthForm({ onSubmit, children }: { onSubmit: (event: FormEvent) => void; children: ReactNode }) {
  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      {children}
    </form>
  );
}
