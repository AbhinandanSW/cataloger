"use client";

import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { useChangePublicationStatus } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { is_public_status, type PublicationStatus } from "@/types/enums";
import { Select } from "@/ui";
import { PasswordSetting } from "./password_setting";
import { ScheduleSetting } from "./schedule_setting";

const STATUS_OPTIONS: { value: PublicationStatus; label: string; description: string }[] = [
  { value: "draft", label: "Draft", description: "Only your team can see it" },
  { value: "unlisted", label: "Unlisted", description: "Anyone with the link" },
  { value: "live", label: "Live", description: "Public and embeddable" },
  { value: "archived", label: "Archived", description: "Hidden from lists and readers" },
];

/** Who can see the publication: its status, a password, and planned status changes. */
export function VisibilityCard({ ws, publication }: { ws: string; publication: PublicationDetail }) {
  const change_status = useChangePublicationStatus(ws);
  const ready = publication.processingStatus === "ready";

  return (
    <SectionCard title="Visibility">
      <Select
        ariaLabel="Status"
        value={publication.status}
        disabled={change_status.isPending}
        onChange={(status) => change_status.mutate({ id: publication.id, status })}
        // A publication still converting cannot be shown to readers yet.
        options={STATUS_OPTIONS.map((option) => ({ ...option, disabled: !ready && is_public_status(option.value) }))}
      />
      <FormError error={change_status.error} />
      <PasswordSetting ws={ws} publication={publication} />
      <ScheduleSetting ws={ws} publication={publication} />
    </SectionCard>
  );
}
