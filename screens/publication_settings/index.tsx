"use client";

import { useParams } from "next/navigation";
import { PublicationHeader } from "@/components/publication_header";
import { PublicationNotFound } from "@/components/publication_not_found";
import { StudioPage } from "@/components/studio_page";
import { ApiRequestError } from "@/common/api_client";
import { has_edit_rights } from "@/common/roles";
import { usePublication } from "@/hooks/queries/use_publications";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { CatalogCard } from "./catalog_card";
import { DangerZone } from "./danger_zone";
import { GeneralCard } from "./general_card";
import { ReaderCard } from "./reader_card";

const SECTIONS = [
  { id: "general", label: "General" },
  { id: "catalog", label: "Catalog" },
  { id: "reader", label: "Reader" },
  { id: "danger", label: "Duplicate or delete" },
];

/**
 * Settings for one publication: name and address, the catalog recipe, the reader's look, and
 * duplicate or delete. Visibility, password, schedule and sharing stay on the Overview tab.
 */
export function PublicationSettingsScreen() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const workspace = useWorkspace(ws);
  const publication = usePublication(id);

  if (publication.error instanceof ApiRequestError && publication.error.status === 404) return <PublicationNotFound ws={ws} />;

  const current = publication.data;
  const workspace_settings = workspace.data?.workspace.settings;
  if (!current || !workspace_settings) return null;

  const can_edit = has_edit_rights(workspace.data?.role);
  const sections = SECTIONS.filter((section) => section.id !== "catalog" || current.recipe);

  return (
    <StudioPage className="max-w-[1240px] gap-5">
      <title>{`${current.name} · Settings`}</title>
      <PublicationHeader
        ws={ws}
        id={id}
        name={current.name}
        tab="settings"
        description="Everything about this flipbook: its name and address, how readers see it, and online orders."
      />

      <div className="grid items-start gap-4 min-[1101px]:grid-cols-[160px_minmax(0,1fr)] min-[1101px]:gap-7">
        <nav aria-label="Settings sections" className="flex gap-0.5 overflow-x-auto [scrollbar-width:none] min-[1101px]:sticky min-[1101px]:top-4 min-[1101px]:flex-col">
          {sections.map((section) => (
            <a key={section.id} href={`#${section.id}`} className="rounded-md px-3 py-2 text-[13.5px] whitespace-nowrap text-muted no-underline hover:bg-surface-2 hover:text-ink">
              {section.label}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-5">
          <GeneralCard key={`${current.name}|${current.slug}|${current.folderId}|${current.layout}`} ws={ws} publication={current} canEdit={can_edit} />
          {current.recipe && <CatalogCard ws={ws} publication={current} recipe={current.recipe} canEdit={can_edit} />}
          <ReaderCard key={JSON.stringify(current.settings)} ws={ws} publication={current} workspaceSettings={workspace_settings} canEdit={can_edit} />
          {can_edit && <DangerZone ws={ws} publication={current} />}
        </div>
      </div>
    </StudioPage>
  );
}
