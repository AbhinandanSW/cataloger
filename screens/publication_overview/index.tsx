"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { KpiTiles } from "@/components/analytics/kpi_tiles";
import { PublicationHeader } from "@/components/publication_header";
import { PublicationNotFound } from "@/components/publication_not_found";
import { SectionCard } from "@/components/section_card";
import { StudioPage } from "@/components/studio_page";
import { ApiRequestError } from "@/common/api_client";
import { has_edit_rights } from "@/common/roles";
import { usePublicationAnalytics } from "@/hooks/queries/use_analytics_data";
import { useOrigin } from "@/hooks/use_origin";
import { usePublication } from "@/hooks/queries/use_publications";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { is_public_status } from "@/types/enums";
import { button_class } from "@/ui";
import { CoverCard } from "./cover_card";
import { ShareCard } from "./share_card";
import { ToolsCard } from "./tools_card";
import { VersionsCard } from "./versions_card";
import { VisibilityCard } from "./visibility_card";

/** A publication at a glance: visibility, sharing, recent numbers, versions and tools. */
export function PublicationOverviewScreen() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const workspace = useWorkspace(ws);
  const publication = usePublication(id);
  const stats = usePublicationAnalytics(id, 30);
  const origin = useOrigin();
  const can_edit = has_edit_rights(workspace.data?.role);
  const base = `/w/${ws}/p/${id}`;

  if (publication.error instanceof ApiRequestError && publication.error.status === 404) {
    return <PublicationNotFound ws={ws} />;
  }
  if (!publication.data) return null;

  const current = publication.data;
  const ready = current.processingStatus === "ready";
  const shareable = is_public_status(current.status);

  return (
    <StudioPage className="max-w-[1200px] gap-[18px]">
      <title>{`${current.name} · Overview`}</title>
      <PublicationHeader
        ws={ws}
        id={id}
        name={current.name}
        tab="overview"
        actions={
          <>
            <a href={`${current.viewerUrl}${shareable ? "" : "?preview=1"}`} target="_blank" rel="noreferrer" className={button_class()}>
              {shareable ? "View ↗" : "Preview ↗"}
            </a>
            {can_edit && ready && (
              <Link href={`${base}/edit`} className={button_class({ variant: "primary" })}>
                Edit hotspots
              </Link>
            )}
          </>
        }
      />

      <div className="grid items-start gap-[18px] min-[901px]:grid-cols-[300px_minmax(0,1fr)]">
        <CoverCard publication={current} />

        <div className="flex min-w-0 flex-col gap-3.5">
          {can_edit && <VisibilityCard ws={ws} publication={current} />}
          <ShareCard ws={ws} publication={current} origin={origin} canEdit={can_edit} />
          <SectionCard
            title="Last 30 days"
            actions={
              <Link href={`${base}/analytics`} className="text-sm font-semibold no-underline">
                All analytics →
              </Link>
            }
          >
            {stats.data && <KpiTiles totals={stats.data.totals} />}
          </SectionCard>
          <VersionsCard ws={ws} publication={current} canEdit={can_edit} />
          {can_edit && ready && <ToolsCard ws={ws} publication={current} />}
        </div>
      </div>
    </StudioPage>
  );
}
