"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { useSchedulePublication } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { Button, Input, Select } from "@/ui";
import { SettingBlock, SettingNote } from "./setting_block";

type Change = "live" | "draft";

const CHANGE_OPTIONS: { value: Change; label: string }[] = [
  { value: "live", label: "Go live" },
  { value: "draft", label: "Back to draft" },
];

/** Go live or back to draft at a set time; the worker applies it within a minute. */
export function ScheduleSetting({ ws, publication }: { ws: string; publication: PublicationDetail }) {
  const schedule = useSchedulePublication(ws);
  const [change, set_change] = useState<Change>(publication.status === "live" ? "draft" : "live");
  const [at, set_at] = useState("");

  const planned: { status: Change; label: string; at: string }[] = [];
  if (publication.publishAt) planned.push({ status: "live", label: "Goes live", at: publication.publishAt });
  if (publication.unpublishAt) planned.push({ status: "draft", label: "Back to draft", at: publication.unpublishAt });

  return (
    <SettingBlock title="Schedule">
      {planned.map((item) => (
        <SettingNote
          key={item.status}
          actions={
            <Button variant="link" className="text-xs text-ink underline" disabled={schedule.isPending} onClick={() => schedule.mutate({ id: publication.id, status: item.status, at: null })}>
              Cancel
            </Button>
          }
        >
          {item.label} {new Date(item.at).toLocaleString()}
        </SettingNote>
      ))}

      <div className="flex flex-wrap items-center gap-2 [&>*]:min-w-0">
        <Select ariaLabel="Scheduled change" value={change} onChange={set_change} options={CHANGE_OPTIONS} />
        <Input type="datetime-local" aria-label="When" value={at} onChange={(event) => set_at(event.target.value)} className="h-[38px] w-auto" />
        <Button
          size="sm"
          disabled={!at || schedule.isPending}
          onClick={() => schedule.mutateAsync({ id: publication.id, status: change, at: new Date(at).toISOString() }).then(() => set_at(""), () => {})}
        >
          Schedule
        </Button>
      </div>
      <FormError error={schedule.error} />
    </SettingBlock>
  );
}
