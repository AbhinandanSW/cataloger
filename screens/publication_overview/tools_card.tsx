"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { useDuplicatePublication, useImportHotspots } from "@/hooks/queries/use_page_manager";
import { usePublications } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { Button, Select } from "@/ui";

type CopyMode = "append" | "replace";

function Tool({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex flex-col gap-0.5">
        <b>{title}</b>
        <small className="text-[12.5px] text-muted">{description}</small>
      </span>
      {action}
    </div>
  );
}

/** Duplicate the publication, or copy hotspots onto it from another one. */
export function ToolsCard({ ws, publication }: { ws: string; publication: PublicationDetail }) {
  const router = useRouter();
  const duplicate = useDuplicatePublication(ws);
  const copy = useImportHotspots(ws, publication.id);
  const others = usePublications(ws);
  const [from, set_from] = useState("");
  const [mode, set_mode] = useState<CopyMode>("append");
  const sources = (others.data?.items ?? []).filter((other) => other.id !== publication.id && other.processingStatus === "ready");

  return (
    <SectionCard title="Tools">
      <Tool
        title="Duplicate"
        description="A new draft with the same pages, hotspots and contents."
        action={
          <Button size="sm" disabled={duplicate.isPending} onClick={() => duplicate.mutateAsync({ id: publication.id }).then((copy_of) => router.push(`/w/${ws}/p/${copy_of.id}`), () => {})}>
            {duplicate.isPending ? "Copying…" : "Duplicate"}
          </Button>
        }
      />
      <FormError error={duplicate.error} />

      <Tool title="Copy hotspots" description="From another publication onto the same page numbers, for a reprint or a new edition." />
      <div className="flex flex-wrap items-center gap-2 [&>*]:min-w-0">
        <Select
          ariaLabel="Copy hotspots from"
          value={from}
          onChange={set_from}
          placeholder="Pick a publication…"
          options={sources.map((source) => ({ value: source.id, label: source.name, description: `${source.pageCount} pages` }))}
        />
        <Select
          ariaLabel="How"
          value={mode}
          onChange={set_mode}
          options={[
            { value: "append", label: "Add to mine" },
            { value: "replace", label: "Replace mine" },
          ]}
        />
        <Button size="sm" disabled={!from || copy.isPending} onClick={() => copy.mutate({ fromPublicationId: from, mode })}>
          {copy.isPending ? "Copying…" : "Copy"}
        </Button>
      </div>
      {copy.data && <p className="text-sm text-muted">Copied {copy.data.copied} hotspots into the draft.</p>}
      <FormError error={copy.error} />
    </SectionCard>
  );
}
