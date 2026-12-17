"use client";

import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { SCHEDULE_OPTIONS } from "@/common/feeds";
import { Button, Select, TextField } from "@/ui";

const CURRENCY_OPTIONS = [
  { value: "EUR", label: "EUR · Euro" },
  { value: "USD", label: "USD · US dollar" },
  { value: "GBP", label: "GBP · Pound" },
  { value: "INR", label: "INR · Rupee" },
];

type ScheduleStepProps = {
  name: string;
  onNameChange: (name: string) => void;
  currency: string;
  onCurrencyChange: (currency: string) => void;
  schedule: string;
  onScheduleChange: (schedule: string) => void;
  /** An uploaded file only changes when a new one is uploaded. */
  fromFile: boolean;
  missing: string[];
  busy: boolean;
  error: unknown;
  onConnect: () => void;
};

/** Step 3: name the feed, pick its currency and how often it refreshes, then connect it. */
export function ScheduleStep(props: ScheduleStepProps) {
  const { name, missing, busy } = props;

  return (
    <SectionCard title="Name and schedule">
      <div className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr]">
        <TextField label="Feed name" value={name} onChange={(event) => props.onNameChange(event.target.value)} maxLength={100} />
        <Select label="Currency" value={props.currency} onChange={props.onCurrencyChange} options={CURRENCY_OPTIONS} />
        {props.fromFile ? (
          <TextField label="Refresh" value="When you upload a new file" readOnly disabled />
        ) : (
          <Select label="Refresh" value={props.schedule} onChange={props.onScheduleChange} options={SCHEDULE_OPTIONS} />
        )}
      </div>

      <FormError error={props.error} />
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={busy || missing.length > 0 || !name.trim()} onClick={props.onConnect}>
          {busy ? "Connecting…" : "Connect and sync"}
        </Button>
        {missing.length > 0 && <span className="text-sm font-semibold text-warn">Choose columns for: {missing.join(", ")}</span>}
      </div>
    </SectionCard>
  );
}
