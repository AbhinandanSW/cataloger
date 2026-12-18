"use client";

import { useState, type FormEvent } from "react";
import { FormError, field_errors } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { folder_options } from "@/common/folder_tree";
import { useFolders } from "@/hooks/queries/use_folders";
import { useUpdatePublication } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import type { PublicationLayout } from "@/types/enums";
import { Button, Select, TextField } from "@/ui";

const SLUG_PATTERN = /^[a-z0-9-]{2,120}$/;

const LAYOUT_OPTIONS = [
  { value: "booklet", label: "Booklet", description: "Cover alone, then two-page spreads" },
  { value: "single", label: "Single pages", description: "One page at a time, also on desktop" },
] as const;

const to_slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .slice(0, 120);

/** Name, address, folder and page layout. Only the changed fields are sent. */
export function GeneralCard({ ws, publication, canEdit }: { ws: string; publication: PublicationDetail; canEdit: boolean }) {
  const update = useUpdatePublication(ws);
  const folders = useFolders(ws);
  const [name, set_name] = useState(publication.name);
  const [slug, set_slug] = useState(publication.slug);
  const [folder_id, set_folder_id] = useState(publication.folderId ?? "");
  const [layout, set_layout] = useState<PublicationLayout>(publication.layout);
  const [saved, set_saved] = useState(false);

  const errors = field_errors(update.error);
  const slug_valid = SLUG_PATTERN.test(slug);
  const changes = {
    ...(name.trim() !== publication.name && { name: name.trim() }),
    ...(slug !== publication.slug && { slug }),
    ...(folder_id !== (publication.folderId ?? "") && { folderId: folder_id || null }),
    ...(layout !== publication.layout && { layout }),
  };
  const changed = Object.keys(changes).length > 0;

  /** Any edit hides the "Saved." note until the next save. */
  const edit =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      set_saved(false);
    };

  async function save(event: FormEvent) {
    event.preventDefault();
    set_saved(false);
    await update.mutateAsync({ id: publication.id, ...changes });
    set_saved(true);
  }

  return (
    <SectionCard title="General" description="The name your team sees, and the address readers open." className="scroll-mt-4" id="general">
      <form className="flex flex-col gap-4" onSubmit={(event) => save(event).catch(() => {})}>
        <fieldset disabled={!canEdit} className="m-0 flex max-w-[640px] flex-col gap-4 border-0 p-0">
          <TextField label="Name" value={name} maxLength={200} required onChange={(event) => edit(set_name)(event.target.value)} error={errors.name} />
          <TextField
            label="Address"
            value={slug}
            onChange={(event) => edit(set_slug)(to_slug(event.target.value))}
            error={slug_valid ? errors.slug : "Use 2–120 lowercase letters, numbers and dashes"}
            hint={
              <>
                Readers open <code className="text-xs">/v/{ws}/{slug || "…"}</code>. Changing it breaks links already shared (short links keep working).
              </>
            }
          />
          <div className="grid gap-3.5 min-[861px]:grid-cols-2">
            <Select label="Folder" value={folder_id} disabled={!canEdit} onChange={edit(set_folder_id)} options={folder_options(folders.data ?? [])} />
            <Select label="Page layout" value={layout} disabled={!canEdit} onChange={edit(set_layout)} options={[...LAYOUT_OPTIONS]} />
          </div>
        </fieldset>

        <FormError error={update.error} />
        {canEdit && (
          <div className="flex items-center gap-3">
            <Button variant="primary" type="submit" disabled={!changed || !slug_valid || !name.trim() || update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
            {saved && <span className="text-sm text-ok">Saved.</span>}
          </div>
        )}
      </form>
    </SectionCard>
  );
}
