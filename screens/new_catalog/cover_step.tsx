"use client";

import { useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { MediaPicker } from "@/components/media_library";
import { Button, TextField } from "@/ui";
import type { Draft } from "./draft";
import { StepCard } from "./step_card";

type CoverStepProps = { ws: string; draft: Draft; onChange: (fields: Partial<Draft>) => void };

/** Step 3: cover title, subtitle and picture, and the back page's text and shop link. */
export function CoverStep({ ws, draft, onChange }: CoverStepProps) {
  const [picking, set_picking] = useState(false);

  return (
    <StepCard title="Cover & back page" description="Without a cover picture, the cover shows your first products.">
      <TextField label="Title" value={draft.title} maxLength={120} placeholder="Spring collection 2027" onChange={(event) => onChange({ title: event.target.value })} />
      <TextField label="Subtitle" value={draft.subtitle} maxLength={200} placeholder="New pieces for kitchen and living" onChange={(event) => onChange({ subtitle: event.target.value })} />

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Cover picture</span>
        <div className="flex items-center gap-2.5">
          <span className="grid size-16 place-items-center overflow-hidden rounded-md border border-dashed border-line-strong bg-surface-2 text-faint">
            {/* eslint-disable-next-line @next/next/no-img-element -- picture from the media library */}
            {draft.coverThumb ? <img src={draft.coverThumb} alt="" className="size-full object-cover" /> : <ImageIcon size={22} aria-hidden="true" />}
          </span>
          <Button size="sm" onClick={() => set_picking(true)}>
            {draft.coverThumb ? "Change" : "Choose from Media"}
          </Button>
          {draft.coverThumb && (
            <Button size="sm" variant="ghost" onClick={() => onChange({ coverAssetId: null, coverThumb: null })}>
              Remove
            </Button>
          )}
        </div>
        <MediaPicker
          ws={ws}
          open={picking}
          kind="image"
          onClose={() => set_picking(false)}
          onPick={(ids, items) => onChange({ coverAssetId: ids[0] ?? null, coverThumb: items[0]?.thumbUrl ?? items[0]?.url ?? null })}
        />
      </div>

      <TextField label="Back page text" value={draft.backText} maxLength={300} placeholder="Discover the full collection online" onChange={(event) => onChange({ backText: event.target.value })} />
      <TextField
        label="Shop link"
        hint="Shown on the back page as a button readers can click"
        value={draft.backUrl}
        placeholder="https://shop.example.com"
        onChange={(event) => onChange({ backUrl: event.target.value })}
      />
    </StepCard>
  );
}
