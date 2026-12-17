import type { FormEvent } from "react";
import { cn } from "@/common/cn";
import { CtaButton, READER_INPUT_CLASS, ReaderField, TextButton } from "../../reader_ui";

type CodeFormProps = {
  email: string;
  code: string;
  onCode: (code: string) => void;
  /** Shown when email is not configured, so checkout can be tried locally. */
  testCode: string | null;
  busy: boolean;
  onSubmit: (event: FormEvent) => void;
  onResend: () => void;
  onChangeEmail: () => void;
};

/** Checkout step 2: the 6-digit code from the email. */
export function CodeForm({ email, code, onCode, testCode, busy, onSubmit, onResend, onChangeEmail }: CodeFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2.5">
      <p className="text-sm text-reader-muted">
        We sent a 6-digit code to <b>{email}</b>. It works for 10 minutes.
      </p>

      {testCode && (
        <p className="rounded-sm border border-dashed border-[#c9a14a] bg-[#fff8ea] px-2.5 py-2 text-[12.5px] text-[#6b4a10]">
          Test mode: the code is <b className="font-mono tracking-[0.1em]">{testCode}</b> <TextButton onClick={() => onCode(testCode)}>Fill it in</TextButton>
        </p>
      )}

      <ReaderField label="Code">
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          autoFocus
          placeholder="••••••"
          value={code}
          onChange={(event) => onCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          className={cn(READER_INPUT_CLASS, "text-center text-[22px] tracking-[0.4em] tabular-nums")}
        />
      </ReaderField>

      <CtaButton type="submit" disabled={busy || code.length !== 6}>
        {busy ? "Placing order…" : "Confirm and place order"}
      </CtaButton>
      <TextButton disabled={busy} onClick={onResend}>
        Send a new code
      </TextButton>
      <TextButton onClick={onChangeEmail}>Change email</TextButton>
    </form>
  );
}
