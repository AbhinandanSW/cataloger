"use client";

import { useState, type FormEvent } from "react";
import { cn } from "@/common/cn";
import { CopyField } from "@/components/copy_field";
import { FormError } from "@/components/form_error";
import { useUpdatePublication } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { Button, Input } from "@/ui";

const ALIAS_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/;

type ShortLinkProps = { ws: string; publication: PublicationDetail; origin: string; canEdit: boolean };

/**
 * The short public link /c/<alias>: easier to type, print or say than /v/<workspace>/<slug>.
 * Unique across all workspaces; the long link keeps working.
 */
export function ShortLink({ ws, publication, origin, canEdit }: ShortLinkProps) {
  const update = useUpdatePublication(ws);
  const [editing, set_editing] = useState(false);
  const [alias, set_alias] = useState(publication.alias ?? publication.slug);
  const valid = ALIAS_PATTERN.test(alias);
  const short_url = publication.alias ? `${origin}/c/${publication.alias}` : null;

  const save = (value: string | null) => update.mutateAsync({ id: publication.id, alias: value }).then(() => set_editing(false), () => {});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) void save(alias);
  };

  if (!canEdit && !short_url) return <p className="text-sm text-muted">No short link yet.</p>;

  return (
    <div className="flex flex-col gap-2 pt-1 text-sm">
      {short_url && !editing ? (
        <>
          <CopyField label="Short link" value={short_url} />
          {canEdit && (
            <span className="flex gap-3">
              <Button
                variant="link"
                className="text-xs text-ink underline"
                onClick={() => {
                  set_alias(publication.alias ?? "");
                  set_editing(true);
                }}
              >
                Change
              </Button>
              <Button variant="link" className="text-xs text-ink underline" onClick={() => save(null)} disabled={update.isPending}>
                Remove
              </Button>
            </span>
          )}
        </>
      ) : (
        <>
          <b>Short link</b>
          <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-muted">{origin.replace(/^https?:\/\//, "")}/c/</span>
            <Input
              value={alias}
              onChange={(event) => set_alias(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 60))}
              aria-label="Short link name"
              aria-invalid={!valid}
              placeholder="spring-sale"
              className={cn("h-[34px] min-w-[140px] flex-1 font-mono text-sm", !valid && "border-bad")}
            />
            <Button size="sm" type="submit" disabled={!valid || update.isPending}>
              {publication.alias ? "Save" : "Create"}
            </Button>
            {editing && (
              <Button size="sm" variant="ghost" onClick={() => set_editing(false)}>
                Cancel
              </Button>
            )}
          </form>
          <small className="text-muted">3–60 lowercase letters, numbers and dashes. The link above keeps working too.</small>
        </>
      )}
      <FormError error={update.error} />
    </div>
  );
}
