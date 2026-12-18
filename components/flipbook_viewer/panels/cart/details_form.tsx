import type { FormEvent } from "react";
import { checkout_email_codes_on } from "@/common/checkout";
import { CtaButton, READER_INPUT_CLASS, ReaderField, TextButton } from "../../reader_ui";

export type Details = { email: string; name: string; phone: string; note: string };

type DetailsFormProps = {
  details: Details;
  onChange: (patch: Partial<Details>) => void;
  /** The email is already confirmed in this browser: the order goes straight through. */
  knownEmail: boolean;
  busy: boolean;
  onSubmit: (event: FormEvent) => void;
  onBack: () => void;
};

/** Checkout step 1: who is ordering. */
export function DetailsForm({ details, onChange, knownEmail, busy, onSubmit, onBack }: DetailsFormProps) {
  const codes_on = checkout_email_codes_on();
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2.5">
      <ReaderField label="Email">
        <input
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={details.email}
          onChange={(event) => onChange({ email: event.target.value })}
          className={READER_INPUT_CLASS}
        />
      </ReaderField>
      <ReaderField label="Name" optional>
        <input autoComplete="name" maxLength={120} value={details.name} onChange={(event) => onChange({ name: event.target.value })} className={READER_INPUT_CLASS} />
      </ReaderField>
      <ReaderField label="Phone" optional>
        <input type="tel" autoComplete="tel" maxLength={40} value={details.phone} onChange={(event) => onChange({ phone: event.target.value })} className={READER_INPUT_CLASS} />
      </ReaderField>
      <ReaderField label="Note for the shop" optional>
        <textarea rows={2} maxLength={1000} value={details.note} onChange={(event) => onChange({ note: event.target.value })} className={READER_INPUT_CLASS} />
      </ReaderField>

      <p className="text-sm text-reader-muted">
        {codes_on && "We email you a code to confirm it's you. "}Nothing is charged now: the shop contacts you about payment.
      </p>
      <CtaButton type="submit" disabled={busy}>
        {busy ? "Please wait…" : knownEmail || !codes_on ? "Place order" : "Email me a code"}
      </CtaButton>
      <TextButton onClick={onBack}>Back to cart</TextButton>
    </form>
  );
}
