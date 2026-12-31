"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { UploadArea } from "@/components/media_library";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { has_edit_rights } from "@/common/roles";
import { useAssets } from "@/hooks/queries/use_assets";
import { useDebouncedValue } from "@/hooks/use_debounced_value";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { Button, FilterChips, SearchInput } from "@/ui";
import { AssetDetails } from "./asset_details";
import { MediaGrid } from "./media_grid";

type Kind = "image" | "video" | undefined;

const FILTERS: { value: Kind; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
];

/** The workspace's images and videos, for image, slideshow and video hotspots. */
export function MediaScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const can_edit = has_edit_rights(workspace.data?.role);
  const [kind, set_kind] = useState<Kind>(undefined);
  const [search, set_search] = useState("");
  const term = useDebouncedValue(search.trim(), 200);
  const assets = useAssets(ws, { kind, q: term || undefined });
  const [open_id, set_open_id] = useState<string | null>(null);
  const items = assets.data ?? [];
  const open_item = items.find((item) => item.id === open_id);

  const grid = <MediaGrid items={items} loading={assets.isPending} filtered={Boolean(term || kind)} onOpen={set_open_id} />;

  return (
    <StudioPage>
      <title>Media library · WizCatalog</title>
      <PageHeader
        crumbs={workspace.data?.workspace.name}
        title="Media library"
        description="Images and videos for image, slideshow and video hotspots. Drop files anywhere below to add them."
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <FilterChips label="Show" value={kind} options={FILTERS} onChange={set_kind} />
        <SearchInput placeholder="Search by file name" aria-label="Search media" value={search} onChange={(event) => set_search(event.target.value)} className="ml-auto" />
      </div>

      {can_edit ? (
        <UploadArea ws={ws}>
          {(open_files, busy) => (
            <>
              <div className="flex items-center gap-3">
                <Button variant="primary" onClick={open_files} disabled={busy}>
                  {busy ? "Uploading…" : "+ Upload"}
                </Button>
                <span className="text-sm text-muted">PNG, JPEG, WebP up to 20 MB · MP4 up to 200 MB. Several at once is fine.</span>
              </div>
              {grid}
            </>
          )}
        </UploadArea>
      ) : (
        grid
      )}

      {open_item && <AssetDetails key={open_item.id} ws={ws} item={open_item} canEdit={can_edit} onClose={() => set_open_id(null)} />}
    </StudioPage>
  );
}
